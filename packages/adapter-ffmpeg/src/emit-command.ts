import {
  effectiveSource,
  getNodeType,
  nameOf,
  type Graph,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type PortType,
} from "@lovely-nodes/core";
import type { CompileProblem, CompileResult } from "./compile-result.js";
import { emissionOrder } from "./emission-order.js";
import { emitNode, type EmitTable } from "./emit.js";

/** Who reads an output: a node's input, or the command's single `-map`. */
type Consumer = { readonly node: Path; readonly input: number } | "map";

/** Where the command's result comes from, and the file it goes to (undefined: the sink). */
type Destination = { readonly source: OutputRef; readonly file: string | undefined };

type DestinationResult = { ok: true; destination: Destination } | { ok: false; problem: CompileProblem };

function outputKey(ref: OutputRef): string {
  return `${ref.node}#o${ref.output}`;
}

function consumerKey(consumer: Consumer): string {
  return consumer === "map" ? "map" : `${consumer.node}#i${consumer.input}`;
}

/** Node inputs by path then input index; the `-map` comes last. */
function compareConsumers(a: Consumer, b: Consumer): number {
  if (a === "map") return b === "map" ? 0 : 1;
  if (b === "map") return -1;
  if (a.node !== b.node) return a.node < b.node ? -1 : 1;
  return a.input - b.input;
}

/** Input-stream labels (`0:v`) are mapped bare; filter labels go in brackets. */
function mapArgument(label: string): string {
  return label.includes(":") ? label : `[${label}]`;
}

function splitFilterFor(portType: PortType | undefined): string {
  return portType === "audio" ? "asplit" : "split";
}

/**
 * A bypassed target forwards its input 0 to the sink; an output target writes the
 * file it is given; any other target sends its output 0 to the sink.
 */
function destinationOf(graph: Graph, emitters: EmitTable, target: Path): DestinationResult {
  const node = graph.nodes[target];
  if (node === undefined) return { ok: false, problem: { type: "path-not-found", path: target } };

  if (node.flags.bypass === true) {
    const source = effectiveSource(graph, { node: target, input: 0 });
    if (source === undefined) return { ok: false, problem: { type: "nothing-to-compile", path: target } };
    return { ok: true, destination: { source, file: undefined } };
  }

  const emission = emitNode(emitters, node.type, node.parms);
  if (emission === undefined) return { ok: false, problem: { type: "no-emitter", path: target, nodeType: node.type } };
  if (emission.kind !== "output") return { ok: true, destination: { source: { node: target, output: 0 }, file: undefined } };

  const source = effectiveSource(graph, { node: target, input: 0 });
  if (source === undefined) return { ok: false, problem: { type: "empty-input", path: target, input: 0 } };
  return { ok: true, destination: { source, file: emission.file } };
}

/** Every reader of each output among `order`, sorted so split branches go out in path order. */
function consumersOf(graph: Graph, types: NodeTypeRegistry, order: readonly Path[], result: OutputRef): Map<string, Consumer[]> {
  const consumers = new Map<string, Consumer[]>();
  const add = (source: OutputRef, consumer: Consumer): void => {
    const list = consumers.get(outputKey(source)) ?? [];
    list.push(consumer);
    consumers.set(outputKey(source), list);
  };

  for (const path of order) {
    const node = graph.nodes[path];
    const inputCount = node === undefined ? 0 : (getNodeType(types, node.type)?.inputs.length ?? 0);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(graph, { node: path, input });
      if (source !== undefined) add(source, { node: path, input });
    }
  }
  add(result, "map");
  for (const list of consumers.values()) list.sort(compareConsumers);
  return consumers;
}

/**
 * Emits ffmpeg arguments for a validated, loop-free graph: `-i` per file input in the
 * order they are reached, one `-filter_complex` (when there are filters), a `split` per
 * fanned-out output, exactly one `-map`, then the output file or the sink.
 */
export function emitCommand(
  graph: Graph,
  types: NodeTypeRegistry,
  emitters: EmitTable,
  target: Path,
  sink: readonly string[],
): CompileResult {
  const resolved = destinationOf(graph, emitters, target);
  if (!resolved.ok) return { ok: false, problems: [resolved.problem] };
  const { source, file } = resolved.destination;

  const order = emissionOrder(graph, types, source.node);
  const consumers = consumersOf(graph, types, order, source);
  const inputArgs: string[] = [];
  const filters: string[] = [];
  const labelOf = new Map<string, string>();
  const problems: CompileProblem[] = [];

  for (const path of order) {
    const node = graph.nodes[path];
    const nodeType = node === undefined ? undefined : getNodeType(types, node.type);
    if (node === undefined || nodeType === undefined) continue;
    const emission = emitNode(emitters, node.type, node.parms);
    if (emission === undefined) {
      problems.push({ type: "no-emitter", path, nodeType: node.type });
      continue;
    }
    if (emission.kind === "output") {
      problems.push({ type: "misplaced-output", path });
      continue;
    }

    const outputLabels: string[] = [];
    if (emission.kind === "input") {
      outputLabels.push(`${inputArgs.length / 2}:v`);
      inputArgs.push("-i", emission.file);
    } else {
      let inputPads = "";
      for (let input = 0; input < nodeType.inputs.length; input++) {
        const label = labelOf.get(consumerKey({ node: path, input }));
        if (label !== undefined) inputPads += `[${label}]`;
      }
      let outputPads = "";
      for (let output = 0; output < nodeType.outputs.length; output++) {
        const label = `${nameOf(path)}_o${output}`;
        outputLabels.push(label);
        outputPads += `[${label}]`;
      }
      filters.push(`${inputPads}${emission.text}${outputPads}`);
    }

    for (let output = 0; output < outputLabels.length; output++) {
      const label = outputLabels[output];
      const readers = consumers.get(outputKey({ node: path, output })) ?? [];
      if (label === undefined || readers.length === 0) continue;
      if (readers.length === 1) {
        const only = readers[0];
        if (only !== undefined) labelOf.set(consumerKey(only), label);
        continue;
      }
      let branchPads = "";
      for (let branch = 0; branch < readers.length; branch++) {
        const reader = readers[branch];
        const branchLabel = `${nameOf(path)}_o${output}_s${branch}`;
        if (reader !== undefined) labelOf.set(consumerKey(reader), branchLabel);
        branchPads += `[${branchLabel}]`;
      }
      const split = splitFilterFor(nodeType.outputs[output]?.type);
      filters.push(`[${label}]${split}=${readers.length}${branchPads}`);
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  const mapLabel = labelOf.get("map");
  if (mapLabel === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };

  const args = [...inputArgs];
  if (filters.length > 0) args.push("-filter_complex", filters.join(";"));
  args.push("-map", mapArgument(mapLabel));
  args.push(...(file === undefined ? sink : [file]));
  return { ok: true, args };
}

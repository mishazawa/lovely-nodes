import {
  effectiveSource,
  portsOf,
  type Graph,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type PortType,
} from "@lovely-nodes/core";
import type { CompileProblem, CompileResult, FilterSource, PadSource } from "./compile-result.js";
import { emissionOrder } from "./emission-order.js";
import { instanceName } from "./instance-name.js";
import { chainText, emitNode, type EmitTable } from "./emit.js";
import { inputCountOf } from "./input-count.js";
import type { StreamLookup } from "./stream-properties.js";

/** Who reads an output: a node's input, or one of the command's `-map`s (by position). */
type Consumer = { readonly node: Path; readonly input: number } | { readonly map: number };

/** The streams the command's result is made of, one `-map` each in order, and the file they go to (undefined: the sink). */
type Destination = { readonly sources: readonly OutputRef[]; readonly file: string | undefined };

type DestinationResult = { ok: true; destination: Destination } | { ok: false; problem: CompileProblem };

function outputKey(ref: OutputRef): string {
  return `${ref.node}#o${ref.output}`;
}

function consumerKey(consumer: Consumer): string {
  return "map" in consumer ? `map#${consumer.map}` : `${consumer.node}#i${consumer.input}`;
}

/** Node inputs by path then input index; the `-map`s come last, in order. */
function compareConsumers(a: Consumer, b: Consumer): number {
  if ("map" in a) return "map" in b ? a.map - b.map : 1;
  if ("map" in b) return -1;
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
 * Instance names for a node's chain: the node's name for its first filter, then
 * `<name>_<filter>` (`trim1_setpts`), so ffmpeg's log names the node.
 */
function chainInstances(name: string, filterNames: readonly string[]): string[] {
  return filterNames.map((filterName, index) => (index === 0 ? name : `${name}_${filterName}`));
}

/** The instance name of the split fanning out `output` of the node: `testsrc1_split`, `input1_o1_split`. */
function splitInstance(name: string, output: number): string {
  return output === 0 ? `${name}_split` : `${name}_o${String(output)}_split`;
}

/** How ffmpeg selects a file's stream of this port type: `v` for video, `a` for audio. */
function streamSpecifierFor(portType: PortType | undefined): string {
  return portType === "audio" ? "a" : "v";
}

/** What reaches each of the node's inputs from `first` on, in input order, leaving out the empty ones. */
function wiredSources(graph: Graph, types: NodeTypeRegistry, path: Path, first = 0): OutputRef[] {
  const inputCount = inputCountOf(graph, types, path);
  const sources: OutputRef[] = [];
  for (let input = first; input < inputCount; input++) {
    const source = effectiveSource(graph, { node: path, input });
    if (source !== undefined) sources.push(source);
  }
  return sources;
}

/**
 * An output target maps each wired input (video, then audio) to its file, or to the sink
 * when it is bypassed; another bypassed target forwards its input 0 to the sink; any
 * other target sends its output `targetOutput` to the sink.
 */
function destinationOf(
  graph: Graph,
  types: NodeTypeRegistry,
  emitters: EmitTable,
  target: Path,
  targetOutput: number,
): DestinationResult {
  const node = graph.nodes[target];
  if (node === undefined) return { ok: false, problem: { type: "path-not-found", path: target } };
  const bypassed = node.flags.bypass === true;
  const emission = emitNode(emitters, node.type, node.parms);

  if (emission?.kind === "output") {
    const sources = wiredSources(graph, types, target);
    if (sources.length === 0) return { ok: false, problem: { type: "nothing-to-compile", path: target } };
    return { ok: true, destination: { sources, file: bypassed ? undefined : emission.file } };
  }

  if (bypassed) {
    const source = effectiveSource(graph, { node: target, input: 0 });
    if (source === undefined) return { ok: false, problem: { type: "nothing-to-compile", path: target } };
    return { ok: true, destination: { sources: [source], file: undefined } };
  }

  if (emission === undefined) return { ok: false, problem: { type: "no-emitter", path: target, nodeType: node.type } };
  return { ok: true, destination: { sources: [{ node: target, output: targetOutput }], file: undefined } };
}

/** Every reader of each output among `order`, sorted so split branches go out in path order. */
function consumersOf(
  graph: Graph,
  types: NodeTypeRegistry,
  order: readonly Path[],
  results: readonly OutputRef[],
): Map<string, Consumer[]> {
  const consumers = new Map<string, Consumer[]>();
  const add = (source: OutputRef, consumer: Consumer): void => {
    const list = consumers.get(outputKey(source)) ?? [];
    list.push(consumer);
    consumers.set(outputKey(source), list);
  };

  for (const path of order) {
    const inputCount = inputCountOf(graph, types, path);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(graph, { node: path, input });
      if (source !== undefined) add(source, { node: path, input });
    }
  }
  for (let map = 0; map < results.length; map++) {
    const result = results[map];
    if (result !== undefined) add(result, { map });
  }
  for (const list of consumers.values()) list.sort(compareConsumers);
  return consumers;
}

/**
 * Emits ffmpeg arguments for a validated, loop-free graph: `-i` per file input in the
 * order they are reached, one `-filter_complex` (when there are filters), a `split` or
 * `asplit` per fanned-out output, one `-map` per result stream, then the output file or
 * the sink. Every filter gets an instance name (`crop@crop1`) and an entry in the
 * source map, with the stream properties `streams` knows for each input pad; a cloned
 * node (`origins`) is named by its own path but mapped to the node it copies. A node
 * inside a subnet is named by its whole path (`instanceName`). `targetOutput` picks which
 * output of an ordinary target goes to the sink (a subnet target compiles the output of
 * the node feeding it, which may be another than 0).
 */
export function emitCommand(
  graph: Graph,
  types: NodeTypeRegistry,
  emitters: EmitTable,
  target: Path,
  sink: readonly string[],
  streams: StreamLookup = () => ({}),
  origins: Readonly<Record<Path, Path>> = {},
  targetOutput = 0,
): CompileResult {
  const originOf = (path: Path): Path => origins[path] ?? path;
  const resolved = destinationOf(graph, types, emitters, target, targetOutput);
  if (!resolved.ok) return { ok: false, problems: [resolved.problem] };
  const { sources, file } = resolved.destination;

  const order = emissionOrder(graph, types, sources.map((source) => source.node));
  const consumers = consumersOf(graph, types, order, sources);
  const inputArgs: string[] = [];
  const filters: string[] = [];
  const labelOf = new Map<string, string>();
  const sourceMap: Record<string, FilterSource> = {};
  const problems: CompileProblem[] = [];

  for (const path of order) {
    const node = graph.nodes[path];
    const ports = node === undefined ? undefined : portsOf(node, types);
    if (node === undefined || ports === undefined) continue;
    // N for amix/concat: the streams that really reach the multi-input (a wire fed nothing through a bypass doesn't count).
    const multiInputs = ports.multiInput === undefined ? 0 : wiredSources(graph, types, path, ports.inputs.length).length;
    const emission = emitNode(emitters, node.type, node.parms, { multiInputs });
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
      const fileIndex = inputArgs.length / 2;
      for (const output of ports.outputs) outputLabels.push(`${fileIndex}:${streamSpecifierFor(output.type)}`);
      inputArgs.push("-i", emission.file);
    } else {
      let inputPads = "";
      const pads: PadSource[] = [];
      const inputCount = inputCountOf(graph, types, path);
      for (let input = 0; input < inputCount; input++) {
        const label = labelOf.get(consumerKey({ node: path, input }));
        const source = effectiveSource(graph, { node: path, input });
        if (label === undefined || source === undefined) continue;
        inputPads += `[${label}]`;
        pads.push({ input, node: originOf(source.node), output: source.output, stream: streams(source) });
      }
      let outputPads = "";
      for (let output = 0; output < ports.outputs.length; output++) {
        const label = `${instanceName(path)}_o${output}`;
        outputLabels.push(label);
        outputPads += `[${label}]`;
      }
      const instances = chainInstances(instanceName(path), emission.filters.map((filter) => filter.name));
      emission.filters.forEach((filter, index) => {
        // A later filter in the chain is fed by the one before it, inside the same node.
        const inputs = index === 0 ? pads : [{ input: 0, node: originOf(path), output: 0, stream: {} }];
        sourceMap[`${filter.name}@${instances[index] ?? ""}`] = { role: "node", node: originOf(path), inputs };
      });
      filters.push(`${inputPads}${chainText(emission.filters, instances)}${outputPads}`);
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
        const branchLabel = `${instanceName(path)}_o${output}_s${branch}`;
        if (reader !== undefined) labelOf.set(consumerKey(reader), branchLabel);
        branchPads += `[${branchLabel}]`;
      }
      const split = splitFilterFor(ports.outputs[output]?.type);
      const instance = splitInstance(instanceName(path), output);
      const stream = streams({ node: path, output });
      const node = originOf(path);
      sourceMap[`${split}@${instance}`] = { role: "split", node, output, inputs: [{ input: 0, node, output, stream }] };
      filters.push(`[${label}]${split}@${instance}=${readers.length}${branchPads}`);
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  const mapArgs: string[] = [];
  for (let map = 0; map < sources.length; map++) {
    const mapLabel = labelOf.get(consumerKey({ map }));
    if (mapLabel === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };
    mapArgs.push("-map", mapArgument(mapLabel));
  }

  const args = [...inputArgs];
  if (filters.length > 0) args.push("-filter_complex", filters.join(";"));
  args.push(...mapArgs);
  args.push(...(file === undefined ? sink : [file]));
  return { ok: true, args, sourceMap, warnings: [] };
}

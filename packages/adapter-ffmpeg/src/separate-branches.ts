import {
  childPath,
  effectiveSource,
  freeName,
  nameOf,
  parentOf,
  portsOf,
  type Graph,
  type GraphNode,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type Wire,
} from "@lovely-nodes/core";
import type { CompileWarning } from "./compile-result.js";
import { emissionOrder } from "./emission-order.js";
import { inputCountOf } from "./input-count.js";
import { multiInputSources } from "./multi-input-sources.js";
import type { StreamLookup } from "./stream-properties.js";

export type BranchOptions = {
  /** Node types that read their multi-input one stream after another (`concat`, `aconcat`). */
  readonly sequential: ReadonlySet<NodeTypeRef>;
  /** Source node types that cost nothing to run twice (`testsrc`, `sine`). */
  readonly generators: ReadonlySet<NodeTypeRef>;
  /** Infers stream properties of a graph, for the memory estimate (clones change the graph as it goes). */
  readonly streamsOf: (graph: Graph) => StreamLookup;
};

export type BranchSeparation = {
  readonly graph: Graph;
  /** Each cloned node's path → the node it copies. */
  readonly origins: Readonly<Record<Path, Path>>;
  readonly warnings: readonly CompileWarning[];
};

/** 8-bit 4:2:0, the usual decoded video frame: 1.5 bytes per pixel. */
const BYTES_PER_PIXEL = 1.5;

/** Every node that really feeds `path` (bypassed nodes followed through), `path` included. */
function upstreamOf(graph: Graph, types: NodeTypeRegistry, path: Path): Set<Path> {
  const seen = new Set<Path>();
  const visit = (node: Path): void => {
    if (seen.has(node)) return;
    seen.add(node);
    const inputCount = inputCountOf(graph, types, node);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(graph, { node, input });
      if (source !== undefined) visit(source.node);
    }
  };
  visit(path);
  return seen;
}

/** A node with nothing really feeding it: a generator or a file. */
function isSource(graph: Graph, types: NodeTypeRegistry, path: Path): boolean {
  const inputCount = inputCountOf(graph, types, path);
  for (let input = 0; input < inputCount; input++) {
    if (effectiveSource(graph, { node: path, input }) !== undefined) return false;
  }
  return true;
}

type Segment = { readonly input: number; readonly source: OutputRef; readonly upstream: Set<Path> };

/** Segments that share any upstream node, transitively, in input order; groups of one left out. */
function sharingGroups(segments: readonly Segment[]): Segment[][] {
  const groups: Segment[][] = [];
  for (const segment of segments) {
    const touching = groups.filter((group) => group.some((other) => [...other.upstream].some((node) => segment.upstream.has(node))));
    const merged = [...touching.flat(), segment].sort((a, b) => a.input - b.input);
    for (const group of touching) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  return groups.filter((group) => group.length > 1).sort((a, b) => (a[0]?.input ?? 0) - (b[0]?.input ?? 0));
}

/** Nodes upstream of two or more of the group's segments. */
function sharedNodes(group: readonly Segment[]): Set<Path> {
  const counts = new Map<Path, number>();
  for (const segment of group) for (const node of segment.upstream) counts.set(node, (counts.get(node) ?? 0) + 1);
  const shared = new Set<Path>();
  for (const [node, count] of counts) if (count > 1) shared.add(node);
  return shared;
}

/** (waiting segments) × (frames per segment) × (frame bytes), or undefined when any of it is unknown. */
function bufferEstimate(waiting: readonly Segment[], streams: StreamLookup): CompileWarning["estimate"] {
  let bytes = 0;
  for (const segment of waiting) {
    const { w, h, fps, duration } = streams(segment.source);
    if (w === undefined || h === undefined || fps === undefined || duration === undefined) return undefined;
    bytes += Math.round(fps * duration) * w * h * BYTES_PER_PIXEL;
  }
  const first = waiting[0] === undefined ? undefined : streams(waiting[0].source);
  if (first?.w === undefined || first.h === undefined || first.duration === undefined) return undefined;
  return { bytes, w: first.w, h: first.h, duration: first.duration };
}

/** A graph under construction: nodes and wires (keyed by their `to` end) that can be replaced. */
type Draft = { nodes: Record<Path, GraphNode>; wires: Map<string, Wire> };

const wireKey = (to: { node: Path; input: number }): string => `${to.node}#i${String(to.input)}`;

/**
 * Gives segment `segment` of `consumer` its own copy of the shared nodes upstream of it:
 * each copy reads from copies, and the segment's own nodes (and the consumer's input)
 * read from the copies instead of the originals. Bypassed nodes on the way are skipped.
 */
function cloneSegment(
  before: Graph,
  types: NodeTypeRegistry,
  draft: Draft,
  origins: Record<Path, Path>,
  consumer: Path,
  segment: Segment,
  shared: ReadonlySet<Path>,
): void {
  const copies = new Map<Path, Path>();
  for (const node of [...segment.upstream].filter((path) => shared.has(path)).sort()) {
    const parent = parentOf(node);
    const taken = new Set<string>();
    for (const path of Object.keys(draft.nodes)) if (parentOf(path) === parent) taken.add(nameOf(path));
    // A copy of a copy is named after the original: testsrc1_c3, not testsrc1_c1_c1.
    const copy = childPath(parent, freeName(`${nameOf(origins[node] ?? node)}_c`, taken, true));
    const original = before.nodes[node];
    if (original === undefined) continue;
    draft.nodes[copy] = { type: original.type, parms: original.parms, flags: {} };
    origins[copy] = origins[node] ?? node;
    copies.set(node, copy);
  }

  const copyOf = (source: OutputRef): OutputRef => ({ node: copies.get(source.node) ?? source.node, output: source.output });

  for (const [node, copy] of copies) {
    const original = before.nodes[node];
    const fixed = original === undefined ? 0 : (portsOf(original, types)?.inputs.length ?? 0);
    let nextMulti = fixed;
    const inputCount = inputCountOf(before, types, node);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(before, { node, input });
      if (source === undefined) continue;
      // A multi-input's copy closes up around wires that were fed nothing.
      const to = { node: copy, input: input < fixed ? input : nextMulti++ };
      draft.wires.set(wireKey(to), { from: copyOf(source), to });
    }
  }

  const readers: { node: Path; inputs: number[] }[] = [{ node: consumer, inputs: [segment.input] }];
  for (const node of segment.upstream) {
    if (shared.has(node)) continue;
    const inputs: number[] = [];
    for (let input = 0; input < inputCountOf(before, types, node); input++) inputs.push(input);
    readers.push({ node, inputs });
  }
  for (const reader of readers) {
    for (const input of reader.inputs) {
      const source = effectiveSource(before, { node: reader.node, input });
      if (source === undefined || !copies.has(source.node)) continue;
      const to = { node: reader.node, input };
      draft.wires.set(wireKey(to), { from: copyOf(source), to });
    }
  }
}

/**
 * Keeps ffmpeg from buffering whole segments when several inputs of a sequential consumer
 * share an upstream output. When every source upstream of the shared part is a generator,
 * each segment after the first gets its own copy of that part (`testsrc1_c1`), so no
 * `split` is needed. When a file is among them, `split` stays and a `split-buffering`
 * warning says what ffmpeg will hold in memory. Consumers are handled upstream first,
 * each on the graph the previous one left. Pure.
 */
export function separateSequentialBranches(graph: Graph, types: NodeTypeRegistry, options: BranchOptions): BranchSeparation {
  let current = graph;
  const origins: Record<Path, Path> = {};
  const warnings: CompileWarning[] = [];

  const consumers = emissionOrder(graph, types, Object.keys(graph.nodes).sort()).filter((path) => {
    const node = graph.nodes[path];
    return node !== undefined && options.sequential.has(node.type);
  });

  for (const consumer of consumers) {
    const segments: Segment[] = multiInputSources(current, types, consumer).map(({ input, source }) => ({
      input,
      source,
      upstream: upstreamOf(current, types, source.node),
    }));
    const draft: Draft = { nodes: { ...current.nodes }, wires: new Map(current.wires.map((wire) => [wireKey(wire.to), wire])) };
    let changed = false;

    for (const group of sharingGroups(segments)) {
      const shared = sharedNodes(group);
      const sources = [...shared].filter((path) => isSource(current, types, path)).sort();
      const onlyGenerators = sources.every((path) => {
        const node = current.nodes[path];
        return node !== undefined && options.generators.has(node.type);
      });

      if (onlyGenerators) {
        for (const segment of group.slice(1)) cloneSegment(current, types, draft, origins, consumer, segment, shared);
        changed = true;
        continue;
      }
      const files = sources.filter((path) => {
        const node = current.nodes[path];
        return node !== undefined && !options.generators.has(node.type);
      });
      const estimate = bufferEstimate(group.slice(1), options.streamsOf(current));
      const warning: CompileWarning = { type: "split-buffering", path: origins[consumer] ?? consumer, inputs: group.map((s) => s.input), sources: files };
      warnings.push(estimate === undefined ? warning : { ...warning, estimate });
    }

    if (changed) current = { nodes: draft.nodes, wires: [...draft.wires.values()] };
  }

  return { graph: current, origins, warnings };
}

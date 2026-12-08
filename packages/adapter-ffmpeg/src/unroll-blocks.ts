import {
  blockRoleOf,
  blocksOf,
  childPath,
  freeName,
  nameOf,
  parentOf,
  type Block,
  type Graph,
  type GraphNode,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type Wire,
} from "@lovely-nodes/core";
import type { CompileProblem } from "./compile-result.js";

/** The most iterations a block end may ask for; more is a `block-iterations` problem. */
export const MAX_BLOCK_ITERATIONS = 1000;

/** The parm of a block end holding how many times its body runs. */
const ITERATIONS = "iterations";

export type UnrolledBlocks =
  | {
      readonly ok: true;
      /** The graph with no block left: begins and ends removed, bodies copied once per iteration. */
      readonly graph: Graph;
      /** Each copy of a body node (`hflip1_i2`) to the user's node it copies. */
      readonly origins: Readonly<Record<Path, Path>>;
      /** Where the given target's output is in the unrolled graph; undefined when nothing feeds it. */
      readonly target: OutputRef | undefined;
    }
  | { readonly ok: false; readonly problems: readonly CompileProblem[] };

/** How many times the block of `end` runs: its `iterations` (1 when bypassed), or why that can't be used. */
function iterationsOf(path: Path, node: GraphNode): number | CompileProblem {
  if (node.flags.bypass === true) return 1;
  const value = Object.hasOwn(node.parms, ITERATIONS) ? node.parms[ITERATIONS] : 1;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_BLOCK_ITERATIONS) return value;
  return { type: "block-iterations", path, parm: ITERATIONS, value, max: MAX_BLOCK_ITERATIONS };
}

/** Every block of the graph, in end path order. */
function allBlocks(graph: Graph, types: NodeTypeRegistry): Block[] {
  const networks = new Set<Path>();
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (blockRoleOf(node, types)?.role === "end") networks.add(parentOf(path));
  }
  const blocks: Block[] = [];
  for (const network of [...networks].sort()) blocks.push(...blocksOf(graph, network, types));
  return blocks.sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0));
}

/**
 * The first block whose body holds no begin, meta or end of another block (an inner
 * block of a nest), or the crossing that leaves none.
 */
function innermost(blocks: readonly Block[]): { block: Block } | { overlap: CompileProblem } {
  const memberOf = new Map<Path, Path>();
  for (const block of blocks) {
    for (const member of [block.begin, ...block.metas, block.end]) memberOf.set(member, block.end);
  }
  let first: CompileProblem | undefined;
  for (const block of blocks) {
    const inside = block.body.find((path) => memberOf.has(path));
    if (inside === undefined) return { block };
    first ??= { type: "blocks-overlap", path: block.end, other: inside };
  }
  return { overlap: first ?? { type: "blocks-overlap", path: "", other: "" } };
}

function sourceInto(wires: readonly Wire[], node: Path, input: number): OutputRef | undefined {
  return wires.find((wire) => wire.to.node === node && wire.to.input === input)?.from;
}

function compareWires(a: Wire, b: Wire): number {
  if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
  return a.to.input - b.to.input;
}

type Step = { graph: Graph; origins: Record<Path, Path>; target: OutputRef | undefined };

/**
 * One block unrolled: body node `s` becomes `s_i1` … `s_iN` (a name taken by a node
 * outside the body gets a numbered suffix instead), copy `k` reading copy `k` of the body
 * where the original read the body, the result of iteration `k - 1` where it read the
 * begin (the begin's input for `k = 1`), and the same outside node where it read one.
 * Outside the block, a read of the begin takes its input, of the end the last
 * iteration's result, of a body node its last copy.
 */
function unrollBlock(
  graph: Graph,
  block: Block,
  iterations: number,
  origins: Readonly<Record<Path, Path>>,
  target: OutputRef | undefined,
): Step | { problems: CompileProblem[] } {
  const { begin, end } = block;
  const body = new Set(block.body);
  const removed = new Set<Path>([begin, end, ...block.body]);

  const nodes: Record<Path, GraphNode> = {};
  const newOrigins: Record<Path, Path> = {};
  const taken = new Map<Path, Set<string>>();
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (removed.has(path)) continue;
    nodes[path] = node;
    const origin = origins[path];
    if (origin !== undefined) newOrigins[path] = origin;
    const siblings = taken.get(parentOf(path)) ?? new Set<string>();
    siblings.add(nameOf(path));
    taken.set(parentOf(path), siblings);
  }

  // copies[k - 1] maps each body node to its copy in iteration k.
  const copies: Map<Path, Path>[] = [];
  for (let k = 1; k <= iterations; k++) {
    const copy = new Map<Path, Path>();
    for (const path of block.body) {
      const node = graph.nodes[path];
      if (node === undefined) continue;
      const parent = parentOf(path);
      const siblings = taken.get(parent) ?? new Set<string>();
      taken.set(parent, siblings);
      const base = `${nameOf(path)}_i${String(k)}`;
      const name = siblings.has(base) ? freeName(`${base}_`, siblings, true) : base;
      siblings.add(name);
      const copyPath = childPath(parent, name);
      nodes[copyPath] = node;
      newOrigins[copyPath] = origins[path] ?? path;
      copy.set(path, copyPath);
    }
    copies.push(copy);
  }

  // results[k]: what iteration k gives (results[0] is the begin's input).
  const endSource = sourceInto(graph.wires, end, 0);
  const results: (OutputRef | undefined)[] = [sourceInto(graph.wires, begin, 0)];
  const inIteration = (ref: OutputRef, k: number): OutputRef | undefined => {
    if (ref.node === begin) return results[k - 1];
    const copy = copies[k - 1]?.get(ref.node);
    return copy === undefined ? ref : { node: copy, output: ref.output };
  };
  for (let k = 1; k <= iterations; k++) {
    results.push(endSource === undefined ? undefined : inIteration(endSource, k));
  }

  const problems: CompileProblem[] = [];
  const tapped = new Set<Path>();
  const fromOutside = (ref: OutputRef): OutputRef | undefined => {
    if (ref.node === begin) return results[0];
    if (ref.node === end) return results[iterations];
    if (!body.has(ref.node)) return ref;
    if (iterations === 0) {
      if (!tapped.has(ref.node)) problems.push({ type: "block-tap-without-iterations", path: ref.node, end });
      tapped.add(ref.node);
      return undefined;
    }
    return inIteration(ref, iterations);
  };

  const wires: Wire[] = [];
  for (const wire of graph.wires) {
    if (wire.to.node === begin || wire.to.node === end) continue;
    if (body.has(wire.to.node)) {
      for (let k = 1; k <= iterations; k++) {
        const from = inIteration(wire.from, k);
        const to = copies[k - 1]?.get(wire.to.node);
        if (from !== undefined && to !== undefined) wires.push({ from, to: { node: to, input: wire.to.input } });
      }
      continue;
    }
    const from = fromOutside(wire.from);
    if (from !== undefined) wires.push(from === wire.from ? wire : { from, to: wire.to });
  }
  const unrolledTarget = target === undefined ? undefined : fromOutside(target);
  if (problems.length > 0) return { problems };
  return { graph: { nodes, wires: wires.sort(compareWires) }, origins: newOrigins, target: unrolledTarget };
}

/**
 * The graph with every block unrolled (ADR 0029), for the ffmpeg compile after
 * `flattenSubnets` and before the rewrite passes. A block's body is copied once per
 * iteration of its end (`iterations`; 1 when the end is bypassed), in a chain: iteration
 * 1 reads the begin's input, each later one the previous result. Copies are named
 * `<name>_i<k>`, so ffmpeg's log tells the iterations apart, and `origins` leads each
 * back to the user's node. Begins and ends become pass-throughs and are removed: a read
 * of the begin from outside the body takes its input, a read of the end the last
 * iteration's result, a read of a body node from outside (a tap) its last copy; with 0
 * iterations the end passes the begin's input through, and a tap is a
 * `block-tap-without-iterations` problem. Nested blocks unroll inner first, so an outer
 * block copies the inner one's copies (`hflip1_i2_i3`: inner iteration 2 of outer
 * iteration 3). `target` (the compiled output) is followed through the same rules.
 *
 * Expects a graph `validate` accepted (block structure, a plain `iterations`). An
 * `iterations` that is not a whole number from 0 to `MAX_BLOCK_ITERATIONS` is a
 * `block-iterations` problem; blocks that cross instead of nesting are `blocks-overlap`.
 * Pure; a graph with no block comes back as the same object.
 */
export function unrollBlocks(graph: Graph, types: NodeTypeRegistry, target?: OutputRef): UnrolledBlocks {
  const problems: CompileProblem[] = [];
  for (const path of Object.keys(graph.nodes).sort()) {
    const node = graph.nodes[path];
    if (node === undefined || blockRoleOf(node, types)?.role !== "end") continue;
    const iterations = iterationsOf(path, node);
    if (typeof iterations !== "number") problems.push(iterations);
  }
  if (problems.length > 0) return { ok: false, problems };

  let step: Step = { graph, origins: {}, target };
  for (;;) {
    const blocks = allBlocks(step.graph, types);
    if (blocks.length === 0) break;
    const next = innermost(blocks);
    if ("overlap" in next) return { ok: false, problems: [next.overlap] };
    const endNode = step.graph.nodes[next.block.end];
    const iterations = endNode === undefined ? 1 : iterationsOf(next.block.end, endNode);
    if (typeof iterations !== "number") return { ok: false, problems: [iterations] };
    const unrolled = unrollBlock(step.graph, next.block, iterations, step.origins, step.target);
    if ("problems" in unrolled) return { ok: false, problems: unrolled.problems };
    step = unrolled;
  }
  return { ok: true, ...step };
}

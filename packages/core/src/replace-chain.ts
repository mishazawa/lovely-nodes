import type { Chain } from "./find-chains.js";
import type { Graph, GraphNode, OutputRef, Wire } from "./graph.js";
import { freeName } from "./naming.js";
import { childPath, nameOf, parentOf, type Path } from "./path.js";
import { unchangedRewrite, type Rewrite } from "./rewrite.js";
import { compareWires, wireInto } from "./wires.js";

/**
 * `chain` cut out of `graph` and `newNodes` put in its place, in order (ADR 0011). The
 * wire into the chain's input 0 feeds the first new node, each new node feeds the next
 * from output 0 into input 0, and every consumer of the chain's last node reads the
 * last new node instead, at the same input index (multi-inputs keep their order). With
 * no new nodes the chain's feeder takes its consumers; when nothing feeds the chain,
 * their inputs are left empty.
 *
 * New nodes live in the first node's network, named `<first>_fused` (numbered when that
 * is taken), so they never take the name of a node in `graph`; a first node that is
 * itself fused lends its stem (`hflip1_fused` → `hflip1_fused`, not `hflip1_fused_fused`).
 * `origins` maps each new node to the whole chain; `replacedBy` maps the chain's last
 * node to whatever now stands in for it.
 * A chain that is empty or names a missing node changes nothing (the same graph object).
 */
export function replaceChain(graph: Graph, chain: Chain, newNodes: readonly GraphNode[]): Rewrite {
  const first = chain[0];
  const last = chain[chain.length - 1];
  if (first === undefined || last === undefined) return unchangedRewrite(graph);
  if (chain.some((path) => graph.nodes[path] === undefined)) return unchangedRewrite(graph);
  const removed = new Set<Path>(chain);

  const nodes: Record<Path, GraphNode> = {};
  const taken = new Set<string>();
  const parent = parentOf(first);
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (removed.has(path)) continue;
    nodes[path] = node;
    if (parentOf(path) === parent) taken.add(nameOf(path));
  }

  const origins: Record<Path, readonly Path[]> = {};
  const added: Path[] = [];
  for (const node of newNodes) {
    const name = freeName(`${fusedStem(nameOf(first))}_fused`, taken, false);
    taken.add(name);
    const path = childPath(parent, name);
    nodes[path] = node;
    origins[path] = [...chain];
    added.push(path);
  }

  const feed = wireInto(graph.wires, { node: first, input: 0 });
  const wires: Wire[] = [];
  for (const wire of graph.wires) {
    if (!removed.has(wire.from.node) && !removed.has(wire.to.node)) wires.push(wire);
  }
  let source: OutputRef | undefined = feed?.from;
  for (const path of added) {
    if (source !== undefined) wires.push({ from: source, to: { node: path, input: 0 } });
    source = { node: path, output: 0 };
  }
  for (const wire of graph.wires) {
    if (wire.from.node === last && !removed.has(wire.to.node) && source !== undefined) {
      wires.push({ from: source, to: wire.to });
    }
  }
  wires.sort(compareWires);

  const replacedBy: Record<Path, Path> = {};
  if (source !== undefined) replacedBy[last] = source.node;
  return { graph: { nodes, wires }, origins, replacedBy };
}

/** `hflip1_fused2` → `hflip1`; any other name is kept. */
function fusedStem(name: string): string {
  const stem = name.replace(/_fused[0-9]*$/, "");
  return stem === "" ? name : stem;
}

import type { Graph, GraphNode, Wire } from "./graph.js";
import { movedPath, type Path } from "./path.js";
import { compareWires } from "./wires.js";

export type Rename = { readonly from: Path; readonly to: Path };

/**
 * The graph with the node at `from` and every descendant re-keyed under `to`, and every
 * wire that refers to them rewritten. `renames` lists the moved paths sorted by old path,
 * so the node comes first.
 */
export function rekeySubtree(graph: Graph, from: Path, to: Path): { graph: Graph; renames: Rename[] } {
  const nodes: Record<Path, GraphNode> = {};
  const renames: Rename[] = [];
  for (const [key, node] of Object.entries(graph.nodes)) {
    const moved = movedPath(key, from, to);
    nodes[moved] = node;
    if (moved !== key) renames.push({ from: key, to: moved });
  }
  renames.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));

  const wires: Wire[] = [];
  for (const wire of graph.wires) wires.push(movedWire(wire, from, to));
  wires.sort(compareWires);

  return { graph: { nodes, wires }, renames };
}

/** True for `root` itself and every path below it. */
export function isInSubtree(path: Path, root: Path): boolean {
  return path === root || path.startsWith(`${root}/`);
}

/** The wire with both ends moved; returned as is when neither end moves. */
function movedWire(wire: Wire, from: Path, to: Path): Wire {
  const fromNode = movedPath(wire.from.node, from, to);
  const toNode = movedPath(wire.to.node, from, to);
  if (fromNode === wire.from.node && toNode === wire.to.node) return wire;
  return { from: { node: fromNode, output: wire.from.output }, to: { node: toNode, input: wire.to.input } };
}

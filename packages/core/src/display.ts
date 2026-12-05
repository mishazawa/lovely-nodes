import type { GraphEvent } from "./event.js";
import { withFlag } from "./flags.js";
import type { Graph, GraphNode } from "./graph.js";
import { nodesIn } from "./network.js";
import { parentOf, type Path } from "./path.js";
import { wireInto } from "./wires.js";

/** The node holding the display flag in `network`, if any. */
export function displayHolder(graph: Graph, network: Path): Path | undefined {
  for (const path of nodesIn(graph, network)) {
    if (graph.nodes[path]?.flags.display === true) return path;
  }
  return undefined;
}

/**
 * Gives `path` the display flag and clears it on its siblings.
 * Returns the new node table, the previous holder (if it was another node) and the events.
 */
export function moveDisplayTo(
  graph: Graph,
  path: Path,
): { nodes: Record<Path, GraphNode>; previous: Path | undefined; events: GraphEvent[] } {
  const nodes: Record<Path, GraphNode> = { ...graph.nodes };
  const events: GraphEvent[] = [];
  let previous: Path | undefined;

  for (const sibling of nodesIn(graph, parentOf(path))) {
    const node = graph.nodes[sibling];
    if (sibling === path || node === undefined || node.flags.display !== true) continue;
    nodes[sibling] = { ...node, flags: withFlag(node.flags, "display", false) };
    events.push({ type: "flag:changed", path: sibling, flag: "display", value: false });
    previous = sibling;
  }

  const target = graph.nodes[path];
  if (target !== undefined && target.flags.display !== true) {
    nodes[path] = { ...target, flags: withFlag(target.flags, "display", true) };
    events.push({ type: "flag:changed", path, flag: "display", value: true });
  }
  return { nodes, previous, events };
}

/**
 * Where display goes when `deleted` (the display node) is removed from `graph`:
 * the node wired into its input 0, else the first remaining sibling by name.
 */
export function displaySuccessor(graph: Graph, deleted: Path): Path | undefined {
  const upstream = wireInto(graph.wires, { node: deleted, input: 0 });
  if (upstream !== undefined && upstream.from.node !== deleted) return upstream.from.node;
  for (const sibling of nodesIn(graph, parentOf(deleted))) {
    if (sibling !== deleted) return sibling;
  }
  return undefined;
}

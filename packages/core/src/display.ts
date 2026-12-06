import { isDot } from "./dot.js";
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
 * Where display goes when `deleted` (the display node) is removed from `graph`: the
 * node wired into its input 0, looking up through dots, else the first remaining
 * sibling by name that is not a dot. Display never lands on a dot (ADR 0015), so a
 * network left with only dots has no display node.
 */
export function displaySuccessor(graph: Graph, deleted: Path): Path | undefined {
  const upstream = upstreamPastDots(graph, deleted);
  if (upstream !== undefined) return upstream;
  for (const sibling of nodesIn(graph, parentOf(deleted))) {
    if (sibling !== deleted && !isDot(graph.nodes[sibling])) return sibling;
  }
  return undefined;
}

/** Whether a node created or moved into `network` gets display: it is not a dot and no node there holds it. */
export function takesDisplayOnArrival(graph: Graph, network: Path, node: Pick<GraphNode, "type">): boolean {
  return !isDot(node) && displayHolder(graph, network) === undefined;
}

/** The first node up the wire into input 0 of `path` that is not a dot, other than `path` itself. */
function upstreamPastDots(graph: Graph, path: Path): Path | undefined {
  const visited = new Set<Path>([path]);
  let wire = wireInto(graph.wires, { node: path, input: 0 });
  while (wire !== undefined) {
    const source = wire.from.node;
    if (visited.has(source)) return undefined;
    if (!isDot(graph.nodes[source])) return source;
    visited.add(source);
    wire = wireInto(graph.wires, { node: source, input: 0 });
  }
  return undefined;
}

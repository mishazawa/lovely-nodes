import type { NodeRename } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import { childPath, isValidName, movedPath, nameOf, parentOf, type Path } from "./path.js";
import { compareWires } from "./wires.js";

/**
 * Renames a node: re-keys it and every descendant and rewrites every wire that refers
 * to them. A name a sibling already has gets the lowest free numeric suffix.
 */
export function renameNode(graph: Graph, command: NodeRename): CommandResult {
  const { path } = command;
  if (!Object.hasOwn(graph.nodes, path)) return refuse({ type: "path-not-found", path });
  if (!isValidName(command.name)) return refuse({ type: "malformed-name", name: command.name });

  const oldName = nameOf(path);
  const parent = parentOf(path);
  const taken = new Set<string>();
  for (const sibling of nodesIn(graph, parent)) {
    if (sibling !== path) taken.add(nameOf(sibling));
  }
  const newPath = childPath(parent, freeName(command.name, taken, false));
  const inverse = [{ type: "node/rename" as const, path: newPath, name: oldName }];
  if (newPath === path) return { ok: true, graph, inverse, events: [] };

  const nodes: Record<Path, GraphNode> = {};
  const renames: { from: Path; to: Path }[] = [];
  for (const [key, node] of Object.entries(graph.nodes)) {
    const moved = movedPath(key, path, newPath);
    nodes[moved] = node;
    if (moved !== key) renames.push({ from: key, to: moved });
  }
  renames.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));

  const wires: Wire[] = [];
  for (const wire of graph.wires) wires.push(movedWire(wire, path, newPath));
  wires.sort(compareWires);

  return { ok: true, graph: { nodes, wires }, inverse, events: [{ type: "node:renamed", renames }] };
}

/** The wire with both ends moved; returned as is when neither end moves. */
function movedWire(wire: Wire, from: Path, to: Path): Wire {
  const fromNode = movedPath(wire.from.node, from, to);
  const toNode = movedPath(wire.to.node, from, to);
  if (fromNode === wire.from.node && toNode === wire.to.node) return wire;
  return { from: { node: fromNode, output: wire.from.output }, to: { node: toNode, input: wire.to.input } };
}

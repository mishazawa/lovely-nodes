import type { Command, NodeReparent } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { displaySuccessor, moveDisplayTo, takesDisplayOnArrival } from "./display.js";
import type { GraphEvent } from "./event.js";
import { withFlag } from "./flags.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import { ROOT, childPath, isValidName, nameOf, parentOf, type Path } from "./path.js";
import { isInSubtree, rekeySubtree } from "./rekey-subtree.js";
import { rewriteMovedReferences } from "./rewrite-moved-references.js";
import { isSubnet } from "./subnet.js";

/**
 * Moves a node and its subtree into `parent`, re-keying paths and rewriting wires as
 * rename does, and rewriting the parm references and `node` parm paths the move affects (ADR 0023, 0029); a taken
 * name gets the lowest free numeric suffix. Refused while the node has wires to nodes
 * outside the moved subtree. The inverse moves back, then sets the old text of every
 * rewritten parm.
 *
 * Display: the node arrives with display only when `parent` had no display node (it was
 * empty or held only dots) and the node is not a dot; otherwise it arrives without. When it held display in
 * the network it leaves, display moves there as on delete.
 */
export function reparentNode(graph: Graph, command: NodeReparent, types: NodeTypeRegistry): CommandResult {
  const { path, parent } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });

  // A network is the root or a subnet.
  if (parent !== ROOT) {
    const parentNode = graph.nodes[parent];
    if (parentNode === undefined) return refuse({ type: "path-not-found", path: parent });
    if (isInSubtree(parent, path)) return refuse({ type: "reparent-into-own-subtree", path, parent });
    if (!isSubnet(parentNode)) return refuse({ type: "parent-not-network", path: parent });
  }
  if (command.name !== undefined && !isValidName(command.name)) {
    return refuse({ type: "malformed-name", name: command.name });
  }
  const outside = wiresLeavingSubtree(graph.wires, path);
  if (outside.length > 0) return refuse({ type: "reparent-with-outside-wires", path, wires: outside });

  const oldParent = parentOf(path);
  const oldName = nameOf(path);
  const taken = new Set<string>();
  for (const sibling of nodesIn(graph, parent)) {
    if (sibling !== path) taken.add(nameOf(sibling));
  }
  const newPath = childPath(parent, freeName(command.name ?? oldName, taken, false));
  const inverse: Command[] = [{ type: "node/reparent", path: newPath, parent: oldParent, name: oldName }];
  if (newPath === path) return { ok: true, graph, inverse, events: [] };

  const rekeyed = rekeySubtree(graph, path, newPath);
  const references = rewriteMovedReferences(graph.nodes, rekeyed.graph.nodes, path, newPath, rekeyed.renames, types);
  const events: GraphEvent[] = [{ type: "node:renamed", renames: rekeyed.renames }, ...references.events];
  if (parent === oldParent) {
    inverse.push(...references.inverse);
    return { ok: true, graph: { nodes: references.nodes, wires: rekeyed.graph.wires }, inverse, events };
  }

  let nodes: Record<Path, GraphNode> = references.nodes;
  const wires = rekeyed.graph.wires;
  const carried = node.flags.display === true;
  const arrivesWithDisplay = takesDisplayOnArrival(graph, parent, node);
  if (carried !== arrivesWithDisplay) {
    // The moved node as rekeyed, its references possibly rewritten.
    const arrived = nodes[newPath] ?? node;
    nodes = { ...nodes, [newPath]: { ...arrived, flags: withFlag(arrived.flags, "display", arrivesWithDisplay) } };
    events.push({ type: "flag:changed", path: newPath, flag: "display", value: arrivesWithDisplay });
  }

  if (carried) {
    // No wire leaves the node, so the successor is the first sibling left behind.
    const successor = displaySuccessor(graph, path);
    if (successor !== undefined) {
      const moved = moveDisplayTo({ nodes, wires }, successor);
      nodes = moved.nodes;
      events.push(...moved.events);
      // Moving back arrives without display, since the successor holds it.
      inverse.push({ type: "flag/set", path, flag: "display", value: true });
    }
  }

  inverse.push(...references.inverse);
  return { ok: true, graph: { nodes, wires }, inverse, events };
}

/** Wires with exactly one end inside the subtree rooted at `root`. */
function wiresLeavingSubtree(wires: readonly Wire[], root: Path): Wire[] {
  const leaving: Wire[] = [];
  for (const wire of wires) {
    if (isInSubtree(wire.from.node, root) !== isInSubtree(wire.to.node, root)) leaving.push(wire);
  }
  return leaving;
}

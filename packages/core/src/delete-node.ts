import type { Command, NodeDelete } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { displaySuccessor, moveDisplayTo } from "./display.js";
import type { GraphEvent } from "./event.js";
import type { Graph, GraphNode } from "./graph.js";
import { nameOf, parentOf, type Path } from "./path.js";
import { wiresTouching } from "./wires.js";

/**
 * Deletes a node and every wire touching it. Deleting the display node moves display
 * to the node wired into its input 0, else to the first remaining sibling by name.
 */
export function deleteNode(graph: Graph, command: NodeDelete): CommandResult {
  const node = graph.nodes[command.path];
  if (node === undefined) return refuse({ type: "path-not-found", path: command.path });

  const removedWires = wiresTouching(graph.wires, command.path);
  let nodes: Record<Path, GraphNode> = { ...graph.nodes };
  delete nodes[command.path];
  const wires = graph.wires.filter((wire) => !removedWires.includes(wire));

  const events: GraphEvent[] = [];
  for (const wire of removedWires) events.push({ type: "wire:disconnected", from: wire.from, to: wire.to });
  events.push({ type: "node:deleted", path: command.path });

  if (node.flags.display === true) {
    const successor = displaySuccessor(graph, command.path);
    if (successor !== undefined) {
      const moved = moveDisplayTo({ nodes, wires }, successor);
      nodes = moved.nodes;
      events.push(...moved.events);
    }
  }

  // Recreating with display takes it back from the successor.
  const inverse: Command[] = [
    {
      type: "node/create",
      nodeType: node.type,
      parent: parentOf(command.path),
      name: nameOf(command.path),
      parms: node.parms,
      flags: node.flags,
    },
  ];
  for (const wire of removedWires) inverse.push({ type: "wire/connect", from: wire.from, to: wire.to });

  return { ok: true, graph: { nodes, wires }, inverse, events };
}

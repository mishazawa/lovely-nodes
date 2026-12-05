import type { Command, NodeDelete } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { GraphEvent } from "./event.js";
import type { Graph, GraphNode } from "./graph.js";
import { nameOf, parentOf } from "./path.js";
import { wiresTouching } from "./wires.js";

export function deleteNode(graph: Graph, command: NodeDelete): CommandResult {
  const node = graph.nodes[command.path];
  if (node === undefined) return refuse({ type: "path-not-found", path: command.path });

  const removedWires = wiresTouching(graph.wires, command.path);
  const nodes: Record<string, GraphNode> = { ...graph.nodes };
  delete nodes[command.path];

  const events: GraphEvent[] = [];
  for (const wire of removedWires) events.push({ type: "wire:disconnected", from: wire.from, to: wire.to });
  events.push({ type: "node:deleted", path: command.path });

  const inverse: Command[] = [
    {
      type: "node/create",
      nodeType: node.type,
      parent: parentOf(command.path),
      name: nameOf(command.path),
      parms: node.parms,
    },
  ];
  for (const wire of removedWires) inverse.push({ type: "wire/connect", from: wire.from, to: wire.to });

  return {
    ok: true,
    graph: { nodes, wires: graph.wires.filter((wire) => !removedWires.includes(wire)) },
    inverse,
    events,
  };
}

import type { Command, NodeDelete } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { displaySuccessor, moveDisplayTo } from "./display.js";
import type { GraphEvent } from "./event.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { compactMultiInput, isMultiIndex, multiWireCount, reinsertCommands } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { nameOf, parentOf, type Path } from "./path.js";
import { portsOf, type NodePorts } from "./ports.js";
import { wiresTouching } from "./wires.js";

/**
 * Deletes a node and every wire touching it; multi-inputs it fed compact. Deleting the
 * display node moves display to the node wired into its input 0, else to the first
 * remaining sibling by name.
 */
export function deleteNode(graph: Graph, command: NodeDelete, types: NodeTypeRegistry): CommandResult {
  const node = graph.nodes[command.path];
  if (node === undefined) return refuse({ type: "path-not-found", path: command.path });

  const removedWires = wiresTouching(graph.wires, command.path);
  let nodes: Record<Path, GraphNode> = { ...graph.nodes };
  delete nodes[command.path];
  let wires = graph.wires.filter((wire) => !removedWires.includes(wire));
  const compacted = new Set<Path>();
  for (const wire of removedWires) {
    const target = wire.to.node;
    const targetPorts = portsAt(graph, types, target);
    if (target === command.path || targetPorts === undefined || compacted.has(target)) continue;
    if (!isMultiIndex(targetPorts, wire.to.input)) continue;
    wires = compactMultiInput(wires, target, targetPorts.inputs.length);
    compacted.add(target);
  }

  // Highest input first per node: applied one by one, each disconnect compacts correctly.
  const events: GraphEvent[] = [];
  for (const wire of [...removedWires].sort(highestInputFirst)) {
    events.push({ type: "wire:disconnected", from: wire.from, to: wire.to });
  }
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
  inverse.push(...reconnectCommands(graph, types, removedWires, wires));

  return { ok: true, graph: { nodes, wires }, inverse, events };
}

/**
 * Commands that put the removed wires back, in sorted order. A wire into another node's
 * multi-input is re-inserted at its old position; `remaining` gives where each such
 * multi-input ends before the first re-insertion.
 */
function reconnectCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  removed: readonly Wire[],
  remaining: readonly Wire[],
): Command[] {
  const commands: Command[] = [];
  const ends = new Map<Path, number>();
  for (const wire of removed) {
    const target = wire.to.node;
    const targetPorts = portsAt(graph, types, target);
    if (targetPorts === undefined || !isMultiIndex(targetPorts, wire.to.input)) {
      commands.push({ type: "wire/connect", from: wire.from, to: wire.to });
      continue;
    }
    const first = targetPorts.inputs.length;
    const end = ends.get(target) ?? first + multiWireCount(remaining, target, first);
    commands.push(...reinsertCommands(wire, end));
    ends.set(target, end + 1);
  }
  return commands;
}

function portsAt(graph: Graph, types: NodeTypeRegistry, path: Path): NodePorts | undefined {
  const node = graph.nodes[path];
  return node === undefined ? undefined : portsOf(node, types);
}

function highestInputFirst(a: Wire, b: Wire): number {
  if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
  return b.to.input - a.to.input;
}

import type { WireReorder } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph, Wire } from "./graph.js";
import { multiWireCount } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { portsOf } from "./ports.js";
import { compareWires } from "./wires.js";

/**
 * Moves the wire at one multi-input position to another; the wires between shift by
 * one towards the gap it left. Both positions must hold wires of the node's multi-input.
 */
export function reorderWire(graph: Graph, command: WireReorder, types: NodeTypeRegistry): CommandResult {
  const { node: path, from, to } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });
  const ports = portsOf(node, types);
  if (ports === undefined) return refuse({ type: "unknown-node-type", nodeType: node.type });

  const first = ports.inputs.length;
  const end = first + multiWireCount(graph.wires, path, first);
  for (const index of [from, to]) {
    if (ports.multiInput === undefined || !Number.isInteger(index) || index < first) {
      return refuse({ type: "port-out-of-range", path, port: "input", index });
    }
    if (index >= end) return refuse({ type: "no-wire", to: { node: path, input: index } });
  }

  const inverse = [{ type: "wire/reorder" as const, node: path, from: to, to: from }];
  if (from === to) return { ok: true, graph, inverse, events: [] };

  const wires: Wire[] = [];
  for (const wire of graph.wires) {
    const input = wire.to.node === path ? movedIndex(wire.to.input, from, to) : wire.to.input;
    wires.push(input === wire.to.input ? wire : { from: wire.from, to: { node: path, input } });
  }
  // Sorted order is by input index, so the moved wires need re-sorting within the node.
  wires.sort(compareWires);

  return {
    ok: true,
    graph: { nodes: graph.nodes, wires },
    inverse,
    events: [{ type: "wire:reordered", node: path, from, to }],
  };
}

/** Where the wire at `index` ends up when the wire at `from` moves to `to`. */
function movedIndex(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < to && index > from && index <= to) return index - 1;
  if (to < from && index >= to && index < from) return index + 1;
  return index;
}

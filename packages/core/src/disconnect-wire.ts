import type { WireDisconnect } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph } from "./graph.js";
import { wireInto, withoutWireInto } from "./wires.js";

export function disconnectWire(graph: Graph, command: WireDisconnect): CommandResult {
  const wire = wireInto(graph.wires, command.to);
  if (wire === undefined) return refuse({ type: "no-wire", to: command.to });

  return {
    ok: true,
    graph: { nodes: graph.nodes, wires: withoutWireInto(graph.wires, command.to) },
    inverse: [{ type: "wire/connect", from: wire.from, to: wire.to }],
    events: [{ type: "wire:disconnected", from: wire.from, to: wire.to }],
  };
}

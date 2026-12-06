import type { Command, WireDisconnect } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph } from "./graph.js";
import { compactMultiInput, isMultiIndex, multiWireCount, reinsertCommands } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { portsOf } from "./ports.js";
import { wireInto, withoutWireInto } from "./wires.js";

/**
 * Removes the wire into an input. Removing one from a multi-input compacts it: later
 * wires shift down by one, and the inverse re-inserts the wire at its original position.
 */
export function disconnectWire(graph: Graph, command: WireDisconnect, types: NodeTypeRegistry): CommandResult {
  const wire = wireInto(graph.wires, command.to);
  if (wire === undefined) return refuse({ type: "no-wire", to: command.to });

  const node = graph.nodes[command.to.node];
  const ports = node === undefined ? undefined : portsOf(node, types);
  let wires = withoutWireInto(graph.wires, command.to);
  let inverse: Command[] = [{ type: "wire/connect", from: wire.from, to: wire.to }];
  if (ports !== undefined && isMultiIndex(ports, command.to.input)) {
    const first = ports.inputs.length;
    wires = compactMultiInput(wires, command.to.node, first);
    inverse = reinsertCommands(wire, first + multiWireCount(wires, command.to.node, first));
  }

  return {
    ok: true,
    graph: { nodes: graph.nodes, wires },
    inverse,
    events: [{ type: "wire:disconnected", from: wire.from, to: wire.to }],
  };
}

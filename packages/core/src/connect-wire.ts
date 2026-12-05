import type { WireConnect } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { GraphEvent } from "./event.js";
import type { Graph } from "./graph.js";
import { parentOf } from "./path.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { reaches, wireInto, withWire, withoutWireInto } from "./wires.js";

/**
 * Connects an output to an input; a wire already in that input is replaced, as in Houdini.
 * Both ends must be in one network, and the wire must not close a loop.
 */
export function connectWire(graph: Graph, command: WireConnect, types: NodeTypeRegistry): CommandResult {
  const { from, to } = command;
  const fromNode = graph.nodes[from.node];
  if (fromNode === undefined) return refuse({ type: "path-not-found", path: from.node });
  const toNode = graph.nodes[to.node];
  if (toNode === undefined) return refuse({ type: "path-not-found", path: to.node });

  if (parentOf(from.node) !== parentOf(to.node)) {
    return refuse({ type: "wire-across-networks", from, to });
  }

  const fromType = getNodeType(types, fromNode.type);
  if (fromType === undefined) return refuse({ type: "unknown-node-type", nodeType: fromNode.type });
  const toType = getNodeType(types, toNode.type);
  if (toType === undefined) return refuse({ type: "unknown-node-type", nodeType: toNode.type });

  if (!Number.isInteger(from.output) || from.output < 0 || from.output >= fromType.outputs.length) {
    return refuse({ type: "port-out-of-range", path: from.node, port: "output", index: from.output });
  }
  if (!Number.isInteger(to.input) || to.input < 0 || to.input >= toType.inputs.length) {
    return refuse({ type: "port-out-of-range", path: to.node, port: "input", index: to.input });
  }

  // The wire it replaces enters `to.node`, so it never lies on a path leaving it.
  if (reaches(graph.wires, to.node, from.node)) return refuse({ type: "wire-loop", from, to });

  const wire = { from: { node: from.node, output: from.output }, to: { node: to.node, input: to.input } };
  const replaced = wireInto(graph.wires, to);
  const events: GraphEvent[] = [];
  if (replaced !== undefined) events.push({ type: "wire:disconnected", from: replaced.from, to: replaced.to });
  events.push({ type: "wire:connected", from: wire.from, to: wire.to });

  return {
    ok: true,
    graph: { nodes: graph.nodes, wires: withWire(withoutWireInto(graph.wires, to), wire) },
    inverse:
      replaced === undefined
        ? [{ type: "wire/disconnect", to: wire.to }]
        : [{ type: "wire/connect", from: replaced.from, to: replaced.to }],
    events,
  };
}

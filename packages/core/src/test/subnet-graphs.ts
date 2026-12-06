// Test-only: node types and helpers for collapse and extract.
import { applyTransaction } from "../apply-transaction.js";
import type { Command } from "../command.js";
import { emptyGraph, type Graph } from "../graph.js";
import { createRegistry, type NodeTypeRegistry } from "../node-type.js";
import { coreNodeTypes } from "../subnet.js";

export const SRC = "test::src::v1";
export const FILTER = "test::filter::v1";
/** No fixed inputs, one multi-input. */
export const MERGE = "test::merge::v1";

export const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: SRC, inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: FILTER, inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  { type: MERGE, inputs: [], multiInput: { accepts: ["video"] }, outputs: [{ type: "video" }], parms: [] },
]);

export function build(commands: readonly Command[], graph: Graph = emptyGraph()): Graph {
  const result = applyTransaction(graph, commands, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result.graph;
}

export function create(nodeType: string, name: string, parent = "/"): Command {
  return { type: "node/create", nodeType, parent, name };
}

export function connect(from: string, to: string, input = 0, output = 0): Command {
  return { type: "wire/connect", from: { node: from, output }, to: { node: to, input } };
}

/** `from.output → to.input` as written in expectations. */
export function wireText(graph: Graph): string[] {
  return graph.wires.map((wire) => `${wire.from.node}.${String(wire.from.output)} → ${wire.to.node}.${String(wire.to.input)}`);
}

export function displayed(graph: Graph): string[] {
  return Object.keys(graph.nodes)
    .filter((path) => graph.nodes[path]?.flags.display === true)
    .sort();
}

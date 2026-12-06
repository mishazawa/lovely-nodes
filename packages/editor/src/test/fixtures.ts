import { coreNodeTypes, createRegistry, type Graph, type GraphNode, type NodeTypeRegistry, type Wire } from "@lovely-nodes/core";

export const types: NodeTypeRegistry = createRegistry([
  { type: "test::source::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "test::audio::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  { type: "test::filter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  {
    type: "test::overlay::v1",
    inputs: [{ accepts: ["video"] }, { accepts: ["video"] }, { accepts: ["video"] }],
    outputs: [{ type: "video" }],
    minInputs: 2,
    parms: [],
  },
  // Houdini's Merge: only a multi-input.
  { type: "test::merge::v1", inputs: [], multiInput: { accepts: ["video"], min: 1 }, outputs: [{ type: "video" }], parms: [] },
  // One fixed input, then a multi-input (flat numbering: its wires are inputs 1, 2, …).
  {
    type: "test::mix::v1",
    inputs: [{ accepts: ["video"] }],
    multiInput: { accepts: ["audio"], label: "Track" },
    outputs: [{ type: "audio" }],
    parms: [],
  },
]);

export function node(type: string, flags: GraphNode["flags"] = {}): GraphNode {
  return { type: `test::${type}::v1`, parms: {}, flags };
}

export function wire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

export function graphOf(nodes: Record<string, GraphNode>, wires: Wire[] = []): Graph {
  return { nodes, wires };
}

/** The test types plus core's subnet types. */
export const subnetTypes: NodeTypeRegistry = createRegistry([...Object.values(types), ...coreNodeTypes]);

export function subnet(): GraphNode {
  return { type: "core::subnet::v1", parms: { inputs: 4, outputs: 1 }, flags: {} };
}

export function subnetInput(input: number): GraphNode {
  return { type: "core::subnet_input::v1", parms: { input }, flags: {} };
}

export function subnetOutput(output = 1): GraphNode {
  return { type: "core::subnet_output::v1", parms: { output }, flags: {} };
}

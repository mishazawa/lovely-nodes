import { createRegistry, type Graph, type GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { inputCountOf } from "./input-count.js";
import { ffmpegNodeTypes } from "./node-types.js";

const types = createRegistry([
  ...ffmpegNodeTypes,
  {
    type: "test::merge::v1",
    inputs: [{ accepts: ["video"] }],
    multiInput: { accepts: ["video"] },
    outputs: [{ type: "video" }],
    parms: [],
  },
]);
const source: GraphNode = { type: "ffmpeg::testsrc::v1", parms: {}, flags: {} };
const merge: GraphNode = { type: "test::merge::v1", parms: {}, flags: {} };
const overlay: GraphNode = { type: "ffmpeg::overlay::v1", parms: {}, flags: {} };

describe("inputCountOf", () => {
  it("counts a fixed-input type's declared inputs, wired or not", () => {
    const graph: Graph = { nodes: { "/o": overlay }, wires: [] };
    expect(inputCountOf(graph, types, "/o")).toBe(2);
  });

  it("adds one input per wire into the multi-input", () => {
    const graph: Graph = {
      nodes: { "/s": source, "/m": merge },
      wires: [
        { from: { node: "/s", output: 0 }, to: { node: "/m", input: 2 } },
        { from: { node: "/s", output: 0 }, to: { node: "/m", input: 0 } },
        { from: { node: "/s", output: 0 }, to: { node: "/m", input: 1 } },
      ],
    };
    expect(inputCountOf(graph, types, "/m")).toBe(3);
  });

  it("is the fixed count when the multi-input has no wires", () => {
    const graph: Graph = { nodes: { "/m": merge }, wires: [] };
    expect(inputCountOf(graph, types, "/m")).toBe(1);
  });

  it("is zero for a missing node or an unknown type", () => {
    const graph: Graph = { nodes: { "/x": { type: "nope::x::v1", parms: {}, flags: {} } }, wires: [] };
    expect(inputCountOf(graph, types, "/missing")).toBe(0);
    expect(inputCountOf(graph, types, "/x")).toBe(0);
  });
});

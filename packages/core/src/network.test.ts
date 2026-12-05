import { describe, expect, it } from "vitest";
import type { Graph, GraphNode } from "./graph.js";
import { nodesIn } from "./network.js";

const node: GraphNode = { type: "test::t::v1", parms: {}, flags: {} };

describe("nodesIn", () => {
  it("lists the direct children of a network, sorted", () => {
    const graph: Graph = { nodes: { "/b1": node, "/a1": node, "/a1/inner1": node }, wires: [] };
    expect(nodesIn(graph, "/")).toEqual(["/a1", "/b1"]);
    expect(nodesIn(graph, "/a1")).toEqual(["/a1/inner1"]);
    expect(nodesIn(graph, "/b1")).toEqual([]);
  });
});

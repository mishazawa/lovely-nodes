import { describe, expect, it } from "vitest";
import { displayHolder, displaySuccessor, moveDisplayTo } from "./display.js";
import type { Graph, GraphNode } from "./graph.js";

const plain: GraphNode = { type: "test::t::v1", parms: {}, flags: {} };
const shown: GraphNode = { type: "test::t::v1", parms: {}, flags: { display: true } };

describe("displayHolder", () => {
  it("finds the display node of a network", () => {
    const graph: Graph = { nodes: { "/a1": plain, "/b1": shown }, wires: [] };
    expect(displayHolder(graph, "/")).toBe("/b1");
    expect(displayHolder({ nodes: { "/a1": plain }, wires: [] }, "/")).toBeUndefined();
  });
});

describe("moveDisplayTo", () => {
  it("sets display on the node, clears its siblings and reports the previous holder", () => {
    const graph: Graph = { nodes: { "/a1": shown, "/b1": plain, "/c1": plain }, wires: [] };
    const moved = moveDisplayTo(graph, "/b1");
    expect(moved.nodes["/a1"]?.flags).toEqual({});
    expect(moved.nodes["/b1"]?.flags).toEqual({ display: true });
    expect(moved.nodes["/c1"]).toBe(plain);
    expect(moved.previous).toBe("/a1");
    expect(moved.events).toEqual([
      { type: "flag:changed", path: "/a1", flag: "display", value: false },
      { type: "flag:changed", path: "/b1", flag: "display", value: true },
    ]);
  });

  it("does nothing for the node that already holds display", () => {
    const graph: Graph = { nodes: { "/a1": shown, "/b1": plain }, wires: [] };
    const moved = moveDisplayTo(graph, "/a1");
    expect(moved.nodes).toEqual(graph.nodes);
    expect(moved.previous).toBeUndefined();
    expect(moved.events).toEqual([]);
  });
});

describe("displaySuccessor", () => {
  it("prefers the node wired into input 0, else the first sibling by name", () => {
    const nodes = { "/a1": plain, "/b1": plain, "/c1": shown };
    const wired: Graph = { nodes, wires: [{ from: { node: "/b1", output: 0 }, to: { node: "/c1", input: 0 } }] };
    expect(displaySuccessor(wired, "/c1")).toBe("/b1");
    expect(displaySuccessor({ nodes, wires: [] }, "/c1")).toBe("/a1");
    expect(displaySuccessor({ nodes: { "/c1": shown }, wires: [] }, "/c1")).toBeUndefined();
  });
});

import type { Graph, GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { Drag } from "./gesture.js";
import { droppedNodePath, nodePickerRows, nodeTypeMatches, pickedNodePath } from "./node-picker.js";

function node(type: string): GraphNode {
  return { type, parms: {}, flags: {} };
}

const graph: Graph = {
  nodes: {
    "/begin1": node("test::begin::v1"),
    "/end1": node("test::end::v1"),
    "/net": node("core::subnet::v1"),
    "/net/end2": node("test::end::v2"),
    "/net/blur1": node("test::blur::v1"),
    "/a1": node("test::blur::v1"),
  },
  wires: [],
};

describe("nodeTypeMatches", () => {
  it("fits every version without one, only that version with one", () => {
    expect(nodeTypeMatches("test::end::v2", "test::end")).toBe(true);
    expect(nodeTypeMatches("test::end::v2", "test::end::v2")).toBe(true);
    expect(nodeTypeMatches("test::end::v2", "test::end::v1")).toBe(false);
    expect(nodeTypeMatches("test::end_cap::v1", "test::end")).toBe(false);
    expect(nodeTypeMatches("test::end::vx", "test::end")).toBe(false);
  });
});

describe("nodePickerRows", () => {
  it("lists every node in tree order, marking the current one", () => {
    const rows = nodePickerRows(graph, { query: "", current: "/end1" });
    expect(rows.map((row) => [row.path, row.depth, row.pickable, row.current])).toEqual([
      ["/a1", 0, true, false],
      ["/begin1", 0, true, false],
      ["/end1", 0, true, true],
      ["/net", 0, true, false],
      ["/net/blur1", 1, true, false],
      ["/net/end2", 1, true, false],
    ]);
  });

  it("narrows to the filtered types, keeping a subnet as the way in", () => {
    const rows = nodePickerRows(graph, { nodeTypes: ["test::end"], query: "", current: null });
    expect(rows.map((row) => [row.name, row.pickable])).toEqual([
      ["end1", true],
      ["net", false],
      ["end2", true],
    ]);
  });

  it("searches the path, ignoring case", () => {
    expect(nodePickerRows(graph, { query: "BLUR", current: null }).map((row) => [row.path, row.pickable])).toEqual([
      ["/net", false],
      ["/net/blur1", true],
    ]);
    expect(nodePickerRows(graph, { query: "zzz", current: null })).toEqual([]);
  });
});

describe("pickedNodePath", () => {
  it("writes the path relative to the holder", () => {
    expect(pickedNodePath("/begin1", "/end1")).toBe("../end1");
    expect(pickedNodePath("/begin1", "/net/end2")).toBe("../net/end2");
    expect(pickedNodePath("/begin1", "/begin1")).toBe(".");
  });
});

describe("droppedNodePath", () => {
  const drag = { kind: "nodes", paths: ["/a1", "/end1"] } as unknown as Drag;
  it("drops the current node when it is dragged, else the first", () => {
    expect(droppedNodePath(drag, "/end1")).toBe("/end1");
    expect(droppedNodePath(drag, "/net")).toBe("/a1");
    expect(droppedNodePath(null, "/end1")).toBeNull();
    expect(droppedNodePath({ kind: "box" } as unknown as Drag, null)).toBeNull();
  });
});

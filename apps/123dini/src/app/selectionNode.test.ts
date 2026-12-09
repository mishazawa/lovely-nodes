import { applyTransaction, displayHolder } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { EMPTY_COOK_CACHE } from "../cook/index.js";
import { cookDisplay } from "./cookDisplay.js";
import { INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import { freeName, selectionNode } from "./selectionNode.js";

describe("selectionNode", () => {
  it("makes a Blast of the picked primitives after the display node, with the display flag", () => {
    const graph = initialGraph(nodeTypes);
    const made = selectionNode(graph, "/", INITIAL_WRANGLE, "delete", { type: "primitive", elements: [0, 1, 3] });
    expect(made.path).toBe("/blast1");
    const applied = applyTransaction(graph, made.commands, nodeTypes);
    if (!applied.ok) return expect.fail(JSON.stringify(applied.error));
    expect(displayHolder(applied.graph, "/")).toBe("/blast1");
    expect(applied.graph.nodes["/blast1"]?.parms).toMatchObject({ group: "0-1 3", grouptype: "prims" });
    // The 2 × 2 grid loses three of its four quads.
    expect(cookDisplay(applied.graph, "/", EMPTY_COOK_CACHE).geometry?.primitives.count).toBe(1);
  });

  it("makes a Group of the picked points, named after the node", () => {
    const graph = initialGraph(nodeTypes);
    const made = selectionNode(graph, "/", INITIAL_WRANGLE, "group", { type: "point", elements: [4] });
    const applied = applyTransaction(graph, made.commands, nodeTypes);
    if (!applied.ok) return expect.fail(JSON.stringify(applied.error));
    expect(applied.graph.nodes["/group1"]?.parms).toMatchObject({ basegroup: "4", grouptype: "points", groupname: "group1" });
    const group = cookDisplay(applied.graph, "/", EMPTY_COOK_CACHE).geometry?.points.groups.get("group1");
    expect(group === undefined ? undefined : [...group].flatMap((m, i) => (m === 1 ? [i] : []))).toEqual([4]);
  });

  it("makes an edge Group named by the picked edges' point pairs", () => {
    const graph = initialGraph(nodeTypes);
    const made = selectionNode(graph, "/", INITIAL_WRANGLE, "group", { type: "edge", elements: [0, 1], pairs: [0, 1, 0, 3] });
    const applied = applyTransaction(graph, made.commands, nodeTypes);
    if (!applied.ok) return expect.fail(JSON.stringify(applied.error));
    expect(applied.graph.nodes["/group1"]?.parms).toMatchObject({ basegroup: "p0-1 p0-3", grouptype: "edges" });
    const pairs = cookDisplay(applied.graph, "/", EMPTY_COOK_CACHE).geometry?.edgeGroups.get("group1");
    expect(pairs === undefined ? undefined : Array.from(pairs)).toEqual([0, 1, 0, 3]);
  });

  it("picks a name no node has", () => {
    const graph = initialGraph(nodeTypes);
    const once = applyTransaction(graph, selectionNode(graph, "/", INITIAL_WRANGLE, "delete", { type: "primitive", elements: [0] }).commands, nodeTypes);
    if (!once.ok) return expect.fail("refused");
    expect(freeName(once.graph, "/", "blast")).toBe("blast2");
  });
});

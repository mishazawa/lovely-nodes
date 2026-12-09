import { applyTransaction, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import { internGraph, sameValue } from "./internGraph.js";

describe("internGraph", () => {
  it("gives a cloned graph back the previous node objects", () => {
    const graph = initialGraph(nodeTypes);
    const interned = internGraph(graph, structuredClone(graph));
    expect(interned.nodes[INITIAL_SOURCE]).toBe(graph.nodes[INITIAL_SOURCE]);
    expect(interned.nodes[INITIAL_WRANGLE]).toBe(graph.nodes[INITIAL_WRANGLE]);
  });

  it("keeps a changed node new and the rest shared", () => {
    const graph = initialGraph(nodeTypes);
    const edited = applyTransaction(graph, [{ type: "parm/set", path: INITIAL_WRANGLE, parm: "snippet", value: "@P.y = 1;" }], nodeTypes);
    if (!edited.ok) throw new Error("edit failed");
    const interned = internGraph(graph, structuredClone(edited.graph));
    expect(interned.nodes[INITIAL_SOURCE]).toBe(graph.nodes[INITIAL_SOURCE]);
    expect(interned.nodes[INITIAL_WRANGLE]).not.toBe(graph.nodes[INITIAL_WRANGLE]);
    expect(interned.nodes[INITIAL_WRANGLE]?.parms.snippet).toBe("@P.y = 1;");
  });

  it("is the sent graph itself with nothing before, or nothing shared", () => {
    const graph = initialGraph(nodeTypes);
    expect(internGraph(undefined, graph)).toBe(graph);
    const other: Graph = { nodes: {}, wires: [] };
    expect(internGraph(other, graph)).toBe(graph);
  });
});

describe("sameValue", () => {
  it("compares plain data deeply", () => {
    expect(sameValue({ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameValue([1, 2], { 0: 1, 1: 2 })).toBe(false);
    expect(sameValue({ expr: "1" }, { expr: "2" })).toBe(false);
    expect(sameValue(null, {})).toBe(false);
  });
});

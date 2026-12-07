import { describe, expect, it } from "vitest";
import type { Graph, GraphNode, ParmValue } from "./graph.js";
import { referenceIndex, referencesHeldBy, referencesInto } from "./reference-index.js";

function node(parms: Record<string, ParmValue> = {}): GraphNode {
  return { type: "test::thing::v1", parms, flags: {} };
}

// References across subnets: out of a subnet, into one from outside, to a subnet's own
// parm, to the holder itself, above the root, and a plain string that only looks like one.
const graph: Graph = {
  nodes: {
    "/src": node({ w: { expr: "(ch ../net/inner/a) + (ch /net/b/y)" }, h: 2 }),
    "/net": node({ amount: 1 }),
    "/net/inner": node({ a: { expr: "(ch ../../src/h)" } }),
    "/net/b": node({ y: { expr: "(ch ../amount) * (ch tz)" }, tz: 0 }),
    "/x": node({ label: "(ch ../src/h)", far: { expr: "(ch ../../q)" }, none: { expr: "iw/2" } }),
  },
  wires: [],
};

describe("referencesHeldBy", () => {
  it("lists a parm's references in text order with their resolved targets", () => {
    expect(referencesHeldBy(graph.nodes, "/src", "w")).toEqual([
      { reference: { start: 0, end: 19, path: "../net/inner/a" }, target: { node: "/net/inner", parm: "a" } },
      { reference: { start: 22, end: 35, path: "/net/b/y" }, target: { node: "/net/b", parm: "y" } },
    ]);
    expect(referencesHeldBy(graph.nodes, "/net/b", "y").map((held) => held.target)).toEqual([
      { node: "/net", parm: "amount" },
      { node: "/net/b", parm: "tz" },
    ]);
  });

  it("gives a null target to a reference above the root", () => {
    expect(referencesHeldBy(graph.nodes, "/x", "far")).toEqual([
      { reference: { start: 0, end: 12, path: "../../q" }, target: null },
    ]);
  });

  it("finds nothing in plain values, expressions with no reference, or missing parms and nodes", () => {
    expect(referencesHeldBy(graph.nodes, "/x", "label")).toEqual([]);
    expect(referencesHeldBy(graph.nodes, "/x", "none")).toEqual([]);
    expect(referencesHeldBy(graph.nodes, "/src", "h")).toEqual([]);
    expect(referencesHeldBy(graph.nodes, "/src", "missing")).toEqual([]);
    expect(referencesHeldBy(graph.nodes, "/missing", "w")).toEqual([]);
  });
});

describe("referencesInto", () => {
  it("lists the parms referring to a node or anything below it", () => {
    const intoNet = referencesInto(graph.nodes, "/net").map(({ path, parm, reference, target }) => ({
      path,
      parm,
      written: reference.path,
      target,
    }));
    expect(intoNet).toEqual([
      { path: "/src", parm: "w", written: "../net/inner/a", target: { node: "/net/inner", parm: "a" } },
      { path: "/src", parm: "w", written: "/net/b/y", target: { node: "/net/b", parm: "y" } },
      { path: "/net/b", parm: "y", written: "../amount", target: { node: "/net", parm: "amount" } },
      { path: "/net/b", parm: "y", written: "tz", target: { node: "/net/b", parm: "tz" } },
    ]);
  });

  it("lists only the references into the subtree asked for", () => {
    expect(referencesInto(graph.nodes, "/net/inner").map((entry) => entry.path)).toEqual(["/src"]);
    expect(referencesInto(graph.nodes, "/src").map((entry) => [entry.path, entry.parm])).toEqual([
      ["/net/inner", "a"],
    ]);
    expect(referencesInto(graph.nodes, "/x")).toEqual([]);
    expect(referencesInto(graph.nodes, "/ne")).toEqual([]);
  });

  it("lists every reference with a target under the root", () => {
    expect(referencesInto(graph.nodes, "/")).toHaveLength(5);
  });

  it("finds references to nodes that do not exist", () => {
    const dangling = { "/a": node({ v: { expr: "(ch ../gone/x)" } }) };
    expect(referencesInto(dangling, "/gone").map((entry) => entry.path)).toEqual(["/a"]);
  });
});

describe("referenceIndex", () => {
  it("is built once per node table, whatever the wires", () => {
    const index = referenceIndex(graph.nodes);
    expect(referenceIndex(graph.nodes)).toBe(index);
    const rewired: Graph = { nodes: graph.nodes, wires: [{ from: { node: "/src", output: 0 }, to: { node: "/x", input: 0 } }] };
    expect(referenceIndex(rewired.nodes)).toBe(index);
  });

  it("is built anew for a new node table", () => {
    const before = referenceIndex(graph.nodes);
    const nodes = { ...graph.nodes, "/x": node({ far: { expr: "(ch ../src/h)" } }) };
    expect(referenceIndex(nodes)).not.toBe(before);
    expect(referencesInto(nodes, "/src").map((entry) => entry.path)).toEqual(["/net/inner", "/x"]);
    expect(referencesInto(graph.nodes, "/src").map((entry) => entry.path)).toEqual(["/net/inner"]);
  });
});

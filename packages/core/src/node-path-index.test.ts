import { describe, expect, it } from "vitest";
import type { GraphNode, ParmValue } from "./graph.js";
import { createRegistry } from "./node-type.js";
import { nodePathIndex, nodePathsHeldBy, nodePathsInto } from "./node-path-index.js";

const LINKER = "test::linker::v1";

const types = createRegistry([
  {
    type: LINKER,
    inputs: [],
    outputs: [],
    parms: [
      { name: "target", type: "node", default: "" },
      { name: "other", type: "node", default: "" },
      { name: "label", type: "string", default: "" },
    ],
  },
]);

function linker(parms: Record<string, ParmValue> = {}): GraphNode {
  return { type: LINKER, parms: { target: "", other: "", label: "", ...parms }, flags: {} };
}

const nodes: Record<string, GraphNode> = {
  "/a": linker({ target: "../net/inner", other: "/net", label: "../net" }),
  "/net": linker({ target: "inner" }),
  "/net/inner": linker({ target: "../../a", other: "../../../far" }),
  "/expr": linker({ target: { expr: "(ch ../a/label)" } }),
  "/unknown": { type: "test::gone::v1", parms: { target: "../a" }, flags: {} },
};

describe("nodePathsHeldBy", () => {
  it("lists the non-empty plain paths of a node's declared node parms, with their targets", () => {
    expect(nodePathsHeldBy(nodes, types, "/a")).toEqual([
      { parm: "target", value: "../net/inner", target: "/net/inner" },
      { parm: "other", value: "/net", target: "/net" },
    ]);
    expect(nodePathsHeldBy(nodes, types, "/net/inner")).toEqual([
      { parm: "target", value: "../../a", target: "/a" },
      { parm: "other", value: "../../../far", target: null },
    ]);
  });

  it("skips expressions, string parms, empty paths and nodes of unknown type", () => {
    expect(nodePathsHeldBy(nodes, types, "/expr")).toEqual([]);
    expect(nodePathsHeldBy(nodes, types, "/unknown")).toEqual([]);
    expect(nodePathsHeldBy(nodes, types, "/missing")).toEqual([]);
  });
});

describe("nodePathsInto", () => {
  it("lists the parms naming a node or anything below it", () => {
    expect(nodePathsInto(nodes, types, "/net")).toEqual([
      { path: "/a", parm: "target", value: "../net/inner", target: "/net/inner" },
      { path: "/a", parm: "other", value: "/net", target: "/net" },
      { path: "/net", parm: "target", value: "inner", target: "/net/inner" },
    ]);
    expect(nodePathsInto(nodes, types, "/a").map((entry) => entry.path)).toEqual(["/net/inner"]);
    expect(nodePathsInto(nodes, types, "/ne")).toEqual([]);
    expect(nodePathsInto(nodes, types, "/")).toHaveLength(4);
  });
});

describe("nodePathIndex", () => {
  it("is cached per node table and registry", () => {
    expect(nodePathIndex(nodes, types)).toBe(nodePathIndex(nodes, types));
    expect(nodePathIndex({ ...nodes }, types)).not.toBe(nodePathIndex(nodes, types));
    expect(nodePathIndex(nodes, createRegistry([]))).not.toBe(nodePathIndex(nodes, types));
  });
});

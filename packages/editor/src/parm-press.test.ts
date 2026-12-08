import { createRegistry, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { parmPressRefusal } from "./parm-press.js";

const types = createRegistry([
  {
    type: "test::cache::v1",
    inputs: [],
    outputs: [],
    parms: [
      { name: "save", label: "Save to Cache", type: "button" },
      { name: "file", type: "string", default: "" },
    ],
  },
]);
const graph: Graph = { nodes: { "/cache1": { type: "test::cache::v1", parms: { file: "" }, flags: {} } }, wires: [] };

describe("parmPressRefusal", () => {
  it("accepts a button the node's type declares", () => {
    expect(parmPressRefusal(graph, types, { path: "/cache1", parm: "save" })).toBeNull();
  });

  it("refuses a missing node, a parm that is not a button and an undeclared parm", () => {
    expect(parmPressRefusal(graph, types, { path: "/gone", parm: "save" })).toBe("No node at /gone");
    expect(parmPressRefusal(graph, types, { path: "/cache1", parm: "file" })).toBe("/cache1 has no button file");
    expect(parmPressRefusal(graph, types, { path: "/cache1", parm: "nope" })).toBe("/cache1 has no button nope");
  });
});

import type { Graph, GraphNode, ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { Operation, OperationDeclaration } from "../operations/index.js";
import { createParmEvaluator } from "./parmValues.js";
import { nodeParms, sameNodeParms } from "./parms.js";

const declaration: OperationDeclaration = {
  name: "probe",
  label: "Probe",
  description: "Has one parm of each plain kind.",
  inputs: [],
  parms: [
    { name: "count", label: "Count", kind: "int", default: 3, help: "An int." },
    { name: "scale", label: "Scale", kind: "float", default: 1.5, help: "A float." },
    { name: "label", label: "Label", kind: "string", default: "a", help: "A string." },
    { name: "on", label: "On", kind: "toggle", default: false, help: "A toggle." },
  ],
};

const probe: Operation = { declaration, run: () => { throw new Error("not run here"); } };

function parmsOf(parms: Record<string, ParmValue>) {
  const node: GraphNode = { type: "sop::probe::v1", parms, flags: {} };
  const graph = { nodes: { "/p": node }, wires: [] } as unknown as Graph;
  return nodeParms(createParmEvaluator(graph, () => probe), "/p", declaration);
}

describe("nodeParms", () => {
  it("fills a missing parm from its default", () => {
    expect(parmsOf({ count: 7 })).toEqual({ type: "parms", parms: { count: 7, scale: 1.5, label: "a", on: false } });
  });

  it("passes plain values through unchanged", () => {
    const stored = { count: 0, scale: -2.25, label: "", on: true };
    expect(parmsOf(stored)).toEqual({ type: "parms", parms: stored });
  });

  it("evaluates expressions, converted to the parm's kind", () => {
    expect(parmsOf({ count: { expr: "(ch scale) * 3" }, label: { expr: '"n" + string(2)' } })).toEqual({
      type: "parms",
      parms: { count: 4, scale: 1.5, label: "n2", on: false },
    });
  });

  it("reports the first parm that cannot be evaluated, by name", () => {
    const result = parmsOf({ scale: { expr: "(ch ../box1/sx) * 2" } });
    expect(result).toEqual({ type: "problem", message: "parm 'scale': (ch ../box1/sx): there is no node /box1" });
  });

  it("ignores undeclared parms", () => {
    expect(parmsOf({ extra: "not declared" })).toEqual({ type: "parms", parms: { count: 3, scale: 1.5, label: "a", on: false } });
  });
});

describe("sameNodeParms", () => {
  it("compares values, not objects", () => {
    expect(sameNodeParms({ type: "parms", parms: { a: 1, b: "x" } }, { type: "parms", parms: { b: "x", a: 1 } })).toBe(true);
    expect(sameNodeParms({ type: "parms", parms: { a: 1 } }, { type: "parms", parms: { a: 2 } })).toBe(false);
    expect(sameNodeParms({ type: "problem", message: "m" }, { type: "problem", message: "m" })).toBe(true);
    expect(sameNodeParms({ type: "problem", message: "m" }, { type: "parms", parms: {} })).toBe(false);
  });
});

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

describe("nodeParms with a multiparm", () => {
  const multi: OperationDeclaration = {
    ...declaration,
    parms: [{ name: "on", label: "On", kind: "toggle", default: false, help: "A toggle." }],
    multiparms: [
      {
        name: "points",
        label: "Points",
        default: 1,
        help: "A count.",
        parms: [
          { name: "use#", label: "Use", kind: "toggle", default: true, help: "Per instance." },
          { name: "pt#x", label: "X", kind: "float", default: 0.5, help: "Per instance.", tuple: { name: "pt#", label: "P" } },
        ],
      },
    ],
  };
  const multiProbe: Operation = { declaration: multi, run: () => { throw new Error("not run here"); } };

  function multiParmsOf(parms: Record<string, ParmValue>) {
    const node: GraphNode = { type: "sop::probe::v1", parms, flags: {} };
    const graph = { nodes: { "/p": node }, wires: [] } as unknown as Graph;
    return nodeParms(createParmEvaluator(graph, () => multiProbe), "/p", multi);
  }

  it("fills the count's default and each instance's block from its defaults", () => {
    expect(multiParmsOf({})).toEqual({ type: "parms", parms: { on: false, points: 1, use1: true, pt1x: 0.5 } });
    expect(multiParmsOf({ points: 2, pt2x: 4 })).toEqual({ type: "parms", parms: { on: false, points: 2, use1: true, pt1x: 0.5, use2: true, pt2x: 4 } });
  });

  it("evaluates an instance's expression, and one referring to an instance parm", () => {
    expect(multiParmsOf({ points: 2, pt1x: { expr: "1 + 1" }, pt2x: { expr: "(ch pt1x) * 2" } })).toMatchObject({ type: "parms", parms: { pt1x: 2, pt2x: 4 } });
  });

  it("leaves out instances past the count", () => {
    expect(multiParmsOf({ points: 0, use1: false })).toEqual({ type: "parms", parms: { on: false, points: 0 } });
  });
});

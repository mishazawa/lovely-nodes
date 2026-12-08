import type { Graph, GraphNode, ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { Operation, OperationDeclaration, ParmDeclaration } from "../operations/index.js";
import { evaluateExpression } from "../snippet/index.js";
import { coerce, createParmEvaluator, literalOf } from "./parmValues.js";

const boxDeclaration: OperationDeclaration = {
  name: "box",
  label: "Box",
  description: "Parms only.",
  inputs: [],
  parms: [
    { name: "size", label: "Size", kind: "float", default: 2, help: "A float." },
    { name: "divs", label: "Divisions", kind: "int", default: 4, help: "An int." },
    { name: "name", label: "Name", kind: "string", default: "box", help: "A string." },
    { name: "on", label: "On", kind: "toggle", default: true, help: "A toggle." },
  ],
};
const box: Operation = { declaration: boxDeclaration, run: () => { throw new Error("not run here"); } };

function node(parms: Record<string, ParmValue>, type = "sop::box::v1"): GraphNode {
  return { type, parms, flags: {} };
}

function evaluatorOf(nodes: Record<string, GraphNode>) {
  const graph = { nodes, wires: [] } as unknown as Graph;
  return createParmEvaluator(graph, (ref) => (ref === "sop::box::v1" ? box : undefined));
}

describe("literalOf", () => {
  it("writes numbers as floats the language reads back exactly", () => {
    for (const value of [0, 3, -3, 0.1, -2.5e-7, 1e21, 123456789.125]) {
      const literal = literalOf(value);
      expect(literal).toBeDefined();
      const result = evaluateExpression(literal ?? "");
      expect(result.ok && result.value).toEqual({ type: "float", value });
    }
    expect(literalOf(Number.NaN)).toBeUndefined();
  });

  it("writes toggles as 0.0 and 1.0 and strings as escaped literals", () => {
    expect(literalOf(true)).toBe("1.0");
    expect(literalOf(false)).toBe("0.0");
    const text = 'a "q" \\ b\nc\td';
    const result = evaluateExpression(literalOf(text) ?? "");
    expect(result.ok && result.value).toEqual({ type: "string", value: text });
  });
});

describe("coerce", () => {
  const parm = (kind: ParmDeclaration["kind"], extra: Partial<ParmDeclaration> = {}): ParmDeclaration => ({
    name: "p",
    label: "P",
    kind,
    default: 0,
    help: "A parm.",
    ...extra,
  });

  it("an int parm truncates a float // houdini-check", () => {
    expect(coerce({ type: "float", value: -2.7 }, parm("int"))).toEqual({ type: "value", value: -2 });
  });

  it("a toggle is on for any non-zero number", () => {
    expect(coerce({ type: "float", value: 0.5 }, parm("toggle"))).toEqual({ type: "value", value: true });
    expect(coerce({ type: "int", value: 0 }, parm("toggle"))).toEqual({ type: "value", value: false });
  });

  it("a string parm takes a number's digits; a number parm refuses a string", () => {
    expect(coerce({ type: "float", value: 1.5 }, parm("string"))).toEqual({ type: "value", value: "1.5" });
    expect(coerce({ type: "string", value: "x" }, parm("float")).type).toBe("problem");
  });

  it("a menu takes one of its tokens, or an item index", () => {
    const menu = parm("menu", { default: "a", menu: [{ token: "a", label: "A" }, { token: "b", label: "B" }] });
    expect(coerce({ type: "string", value: "b" }, menu)).toEqual({ type: "value", value: "b" });
    expect(coerce({ type: "int", value: 1 }, menu)).toEqual({ type: "value", value: "b" });
    expect(coerce({ type: "string", value: "c" }, menu).type).toBe("problem");
    expect(coerce({ type: "int", value: 2 }, menu).type).toBe("problem");
  });
});

describe("createParmEvaluator", () => {
  it("reads a sibling's parm by a relative path, and its own by a bare name", () => {
    const evaluator = evaluatorOf({
      "/geo/box1": node({ size: 3 }),
      "/geo/box2": node({ size: { expr: "(ch ../box1/size) * 2" }, divs: { expr: "(ch size) + 1" } }),
    });
    expect(evaluator.valueOf("/geo/box2", "size")).toEqual({ type: "value", value: 6 });
    expect(evaluator.valueOf("/geo/box2", "divs")).toEqual({ type: "value", value: 7 });
  });

  it("follows a chain of expressions, an absolute path, and a parm the node does not hold (its default)", () => {
    const evaluator = evaluatorOf({
      "/a": node({}),
      "/b": node({ size: { expr: "(ch /a/size) + 0.5" } }),
      "/c": node({ name: { expr: '(ch ../b/size) > 2 ? "big" : "small"' } }),
    });
    expect(evaluator.valueOf("/c", "name")).toEqual({ type: "value", value: "big" });
  });

  it("reads strings and toggles", () => {
    const evaluator = evaluatorOf({
      "/a": node({ name: "pig", on: false }),
      "/b": node({ name: { expr: '(ch ../a/name) + "1"' }, divs: { expr: "(ch ../a/on) + 10" } }),
    });
    expect(evaluator.valueOf("/b", "name")).toEqual({ type: "value", value: "pig1" });
    expect(evaluator.valueOf("/b", "divs")).toEqual({ type: "value", value: 10 });
  });

  it("reads a parm held by a node of a type it does not know, as stored", () => {
    const evaluator = evaluatorOf({
      "/net": node({ amount: 0.25 }, "lovely::subnet::v1"),
      "/net/box1": node({ size: { expr: "(ch ../amount) * 4" } }),
    });
    expect(evaluator.valueOf("/net/box1", "size")).toEqual({ type: "value", value: 1 });
  });

  it("reports broken references: no node, no parm, above the root", () => {
    const evaluator = evaluatorOf({
      "/a": node({ size: { expr: "(ch ../nope/size)" }, divs: { expr: "(ch nope)" }, name: { expr: "(ch ../../x)" } }),
    });
    expect(evaluator.valueOf("/a", "size")).toEqual({ type: "problem", message: "(ch ../nope/size): there is no node /nope" });
    expect(evaluator.valueOf("/a", "divs")).toEqual({ type: "problem", message: "(ch nope): /a has no parm 'nope'" });
    expect(evaluator.valueOf("/a", "name")).toEqual({ type: "problem", message: "(ch ../../x): the path climbs above the root" });
  });

  it("reports a cycle instead of looping", () => {
    const evaluator = evaluatorOf({
      "/a": node({ size: { expr: "(ch ../b/size)" } }),
      "/b": node({ size: { expr: "(ch ../a/size) + 1" } }),
    });
    const result = evaluator.valueOf("/a", "size");
    expect(result.type).toBe("problem");
    expect(result.type === "problem" && result.message).toContain("reference cycle");
  });

  it("reports an expression that does not compile, with its text", () => {
    const evaluator = evaluatorOf({ "/a": node({ size: { expr: "1 +" } }) });
    const result = evaluator.valueOf("/a", "size");
    expect(result.type === "problem" && result.message).toMatch(/^expression "1 \+": /);
  });

  it("keeps an escaped \\(ch as text", () => {
    const evaluator = evaluatorOf({ "/a": node({ name: { expr: '"\\(ch x)"' } }) });
    expect(evaluator.valueOf("/a", "name")).toEqual({ type: "value", value: "(ch x)" });
  });
});

import { describe, expect, it } from "vitest";
import type { ParmValue } from "./graph.js";
import { nodeReferenceMarkdown } from "./node-reference.js";
import { createRegistry, type NodeType } from "./node-type.js";
import { conditionHolds, parseParmCondition, type ConditionGroup } from "./parm-condition.js";

function parsed(text: string): readonly ConditionGroup[] {
  const result = parseParmCondition(text);
  if (!result.ok) throw new Error(`${result.message} at ${String(result.at)}`);
  return result.groups;
}

function holds(text: string, parms: Readonly<Record<string, ParmValue>>): boolean {
  return conditionHolds(parsed(text), (name) => parms[name]);
}

describe("parseParmCondition (ADR 0041)", () => {
  it("reads groups of terms, Houdini style", () => {
    expect(parsed("{ mode != noise } { type == 0 scale >= -1.5 }")).toEqual([
      [{ parm: "mode", op: "!=", value: { text: "noise", quoted: false } }],
      [
        { parm: "type", op: "==", value: { text: "0", quoted: false } },
        { parm: "scale", op: ">=", value: { text: "-1.5", quoted: false } },
      ],
    ]);
  });

  it("takes quoted strings with escapes, tight spacing and # in names", () => {
    expect(parsed(`{usept#==0}{name=="a b"}{q != 'it\\'s'}`)).toEqual([
      [{ parm: "usept#", op: "==", value: { text: "0", quoted: false } }],
      [{ parm: "name", op: "==", value: { text: "a b", quoted: true } }],
      [{ parm: "q", op: "!=", value: { text: "it's", quoted: true } }],
    ]);
  });

  it("reads an empty text as no groups and an empty group as one with no terms", () => {
    expect(parsed("")).toEqual([]);
    expect(parsed("  ")).toEqual([]);
    expect(parsed("{ }")).toEqual([[]]);
  });

  it("refuses what is not the grammar, saying where", () => {
    for (const bad of ["mode == 1", "{ mode == 1", "{ mode 1 }", "{ mode =~ a* }", "{ 1x == 2 }", "{ mode == }", '{ a == "open }', "{ a == 1 } x"]) {
      const result = parseParmCondition(bad);
      expect(result.ok, bad).toBe(false);
      if (!result.ok) expect(result.at).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("conditionHolds (ADR 0041)", () => {
  const parms = { mode: "noise", type: 2, scale: 0.5, use: true, off: false, e: { expr: "1" } };

  it("is true when some group has every term true", () => {
    expect(holds("{ mode == noise }", parms)).toBe(true);
    expect(holds("{ mode == noise type == 1 }", parms)).toBe(false);
    expect(holds("{ mode == noise type == 1 } { scale < 1 }", parms)).toBe(true);
    expect(holds("{ }", parms)).toBe(true);
    expect(holds("", parms)).toBe(false);
  });

  it("compares numbers with all six operators and a toggle as 1 or 0", () => {
    expect(["== 2", "!= 3", "< 3", "<= 2", "> 1", ">= 2"].every((term) => holds(`{ type ${term} }`, parms))).toBe(true);
    expect(["== 3", "!= 2", "< 2", "<= 1", "> 2", ">= 3"].some((term) => holds(`{ type ${term} }`, parms))).toBe(false);
    expect(holds("{ use == 1 off == 0 }", parms)).toBe(true);
    expect(holds("{ scale == 5e-1 }", parms)).toBe(true);
  });

  it("compares a string by == and != on the literal's text only", () => {
    expect(holds('{ mode == "noise" }', parms)).toBe(true);
    expect(holds("{ mode != linear }", parms)).toBe(true);
    expect(holds("{ mode > a }", parms)).toBe(false);
  });

  it("is false for an unknown parm, an expression or a comparison that does not fit", () => {
    expect(holds("{ missing == 0 }", parms)).toBe(false);
    expect(holds("{ missing != 0 }", parms)).toBe(false);
    expect(holds("{ e == 1 }", parms)).toBe(false);
    expect(holds("{ type == two }", parms)).toBe(false);
    expect(holds("{ type != two }", parms)).toBe(false);
    expect(holds('{ type == "2" }', parms)).toBe(false);
  });
});

describe("createRegistry checks conditions (ADR 0041)", () => {
  function typeWith(parms: NodeType["parms"]): NodeType {
    return { type: "test::c::v1", inputs: [], outputs: [], parms };
  }

  it("throws on a condition that does not parse, on a parm, in a folder or a block", () => {
    expect(() => createRegistry([typeWith([{ name: "a", type: "int", default: 0, hideWhen: "{ b == }" }])])).toThrow(/hideWhen of a/);
    expect(() =>
      createRegistry([typeWith([{ name: "f", label: "F", type: "folder", style: "simple", disableWhen: "x", parms: [] }])]),
    ).toThrow(/disableWhen of f/);
    expect(() =>
      createRegistry([typeWith([{ name: "m", type: "multi", parms: [{ name: "p#", type: "int", default: 0, hideWhen: "{ a" }] }])]),
    ).toThrow(/hideWhen of p#/);
  });

  it("throws on # outside a multiparm's block, and takes it inside one", () => {
    expect(() => createRegistry([typeWith([{ name: "a", type: "int", default: 0, hideWhen: "{ use# == 0 }" }])])).toThrow(/#/);
    expect(() =>
      createRegistry([
        typeWith([
          { name: "pts", type: "multi", parms: [{ name: "use#", type: "toggle", default: true }, { name: "p#", type: "float", default: 0, disableWhen: "{ use# == 0 }" }] },
        ]),
      ]),
    ).not.toThrow();
  });
});

describe("nodeReferenceMarkdown lists conditions (ADR 0041)", () => {
  it("adds them to the parm's row as written", () => {
    const text = nodeReferenceMarkdown(
      [{ type: "test::c::v1", inputs: [], outputs: [], parms: [{ name: "seed", type: "int", default: 0, help: "Random.", disableWhen: "{ mode != noise }", hideWhen: "{ off == 1 }" }] }],
      { title: "T" },
    );
    expect(text).toContain("Random. Disabled when `{ mode != noise }`. Hidden when `{ off == 1 }`.");
  });
});

import { describe, expect, it } from "vitest";
import type { NodeType } from "./node-type.js";
import { fillParms, isValueOfKind } from "./parms.js";

describe("isValueOfKind", () => {
  it("checks each parm kind", () => {
    expect(isValueOfKind(3, "int")).toBe(true);
    expect(isValueOfKind(3.5, "int")).toBe(false);
    expect(isValueOfKind(3.5, "float")).toBe(true);
    expect(isValueOfKind(Number.NaN, "float")).toBe(false);
    expect(isValueOfKind("x", "string")).toBe(true);
    expect(isValueOfKind("clock", "menu")).toBe(true);
    expect(isValueOfKind(1, "menu")).toBe(false);
    expect(isValueOfKind("../end1", "node")).toBe(true);
    expect(isValueOfKind("", "node")).toBe(true);
    expect(isValueOfKind(1, "node")).toBe(false);
    expect(isValueOfKind(true, "toggle")).toBe(true);
    expect(isValueOfKind("true", "toggle")).toBe(false);
    expect(isValueOfKind(true, "button")).toBe(false);
    expect(isValueOfKind("", "button")).toBe(false);
  });
});

describe("fillParms", () => {
  const nodeType: NodeType = {
    type: "test::t::v1",
    inputs: [],
    outputs: [],
    parms: [
      { name: "a", type: "int", default: 1 },
      { name: "b", type: "string", default: "x" },
    ],
  };

  it("fills defaults and applies overrides", () => {
    expect(fillParms(nodeType, { b: "y" })).toEqual({ ok: true, parms: { a: 1, b: "y" } });
  });

  it("refuses undeclared parms and wrong kinds", () => {
    expect(fillParms(nodeType, { c: 1 })).toEqual({
      ok: false,
      error: { type: "undeclared-parm", nodeType: "test::t::v1", parm: "c" },
    });
    expect(fillParms(nodeType, { a: "1" })).toEqual({
      ok: false,
      error: { type: "wrong-parm-kind", parm: "a", expected: "int" },
    });
  });

  it("gives a button no entry and refuses a value for it", () => {
    const withButton: NodeType = { ...nodeType, parms: [...nodeType.parms, { name: "save", label: "Save", type: "button" }] };
    expect(fillParms(withButton, {})).toEqual({ ok: true, parms: { a: 1, b: "x" } });
    expect(fillParms(withButton, { save: true })).toEqual({ ok: false, error: { type: "parm-is-button", parm: "save" } });
    expect(fillParms(withButton, { save: { expr: "1" } })).toEqual({ ok: false, error: { type: "parm-is-button", parm: "save" } });
  });
});

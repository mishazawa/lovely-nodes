import { describe, expect, it } from "vitest";
import type { FunctionDefinition, Parameter } from "./ast.js";
import { statement, statements, typeText } from "./parse-test-helpers.js";

function paramText(p: Parameter): string {
  return `${p.isConst ? "const " : ""}${p.isExport ? "export " : ""}${typeText(p.valueType)} ${p.name}`;
}

function signature(source: string): string {
  const f = statement(source) as FunctionDefinition;
  expect(f.type).toBe("FunctionDefinition");
  return `${typeText(f.returnType)} ${f.name}(${f.params.map(paramText).join("; ")})`;
}

describe("parse: function definitions", () => {
  it.each([
    ["float f() { return 1; }", "float f()"],
    ["int test(int a, b; string c) {}", "int test(int a; int b; string c)"],
    ["function vector[] rgb() {}", "vector[] rgb()"],
    ["function void g(export float x; const vector a, b[]) {}", "void g(export float x; const vector a; const vector[] b)"],
    ["void h(float a[]) {}", "void h(float[] a)"],
    ["void k(float a, float b; int c) {}", "void k(float a; float b; int c)"],
    ["void m(float a, const int b) {}", "void m(float a; const int b)"],
    ["mystruct make(mystruct s; int n) {}", "mystruct make(mystruct s; int n)"],
    ["function mystruct[] all() {}", "mystruct[] all()"],
    ["void n(int[] a, b) {}", "void n(int[] a; int[] b)"],
  ])("%s", (source, text) => {
    expect(signature(source)).toBe(text);
  });

  it("keeps the body and ranges", () => {
    const f = statement("float twice(float x) { return x * 2; }") as FunctionDefinition;
    expect(f).toMatchObject({
      name: "twice",
      nameRange: { start: { offset: 6 }, end: { offset: 11 } },
      params: [{ name: "x", range: { start: { offset: 12 }, end: { offset: 19 } } }],
      body: { type: "Block", body: [{ type: "Return" }] },
      range: { start: { offset: 0 }, end: { offset: 38 } },
    });
  });

  it("parses functions followed by statements, and nested functions", () => {
    expect(statements("float sq(float x) { return x * x; } @P.y = sq(@P.x);")).toMatchObject([
      { type: "FunctionDefinition", name: "sq" },
      { type: "ExpressionStatement" },
    ]);
    expect(statement("void outer() { function int inner() { return 1; } int x = inner(); }")).toMatchObject({
      body: { body: [{ type: "FunctionDefinition", name: "inner" }, { type: "Declaration" }] },
    });
  });
});

describe("parse: structs", () => {
  it("parses members with defaults, lists, arrays and methods", () => {
    const s = statement(`
      struct basis {
        vector i = {1, 0, 0}, j, k;
        float weights[];
        int ival = 3;
        float len() { return length(this.i); }
        function void scale(float f) { i *= f; }
      };
    `);
    expect(s).toMatchObject({
      type: "StructDefinition",
      name: "basis",
      members: [
        {
          type: "Declaration",
          baseType: { name: "vector" },
          declarators: [{ name: "i", init: { type: "BraceList" } }, { name: "j", init: null }, { name: "k" }],
        },
        { baseType: { name: "float" }, declarators: [{ name: "weights", isArray: true }] },
        { declarators: [{ name: "ival", init: { value: 3 } }] },
      ],
      methods: [
        { name: "len", returnType: { name: "float" }, params: [] },
        { name: "scale", params: [{ name: "f" }] },
      ],
    });
  });

  it("accepts a struct without the trailing ';' and with struct-typed members", () => {
    expect(statements("struct a { float x; } struct b { a inner; a list[]; } b v;")).toMatchObject([
      { type: "StructDefinition", name: "a" },
      { type: "StructDefinition", name: "b", members: [{ baseType: { name: "a" } }, { declarators: [{ isArray: true }] }] },
      { type: "Declaration", baseType: { name: "b" } },
    ]);
  });

  it("parses an empty struct", () => {
    expect(statement("struct e {}")).toMatchObject({ members: [], methods: [] });
  });
});

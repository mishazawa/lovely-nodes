import { describe, expect, it } from "vitest";
import type { Declaration, Statement } from "./ast.js";
import { sexpr, statement, statements, typeText } from "./parse-test-helpers.js";

/** A declaration as `const? type name[]=init, …` for compact assertions. */
function declText(d: Statement): string {
  if (d.type !== "Declaration") throw new Error(`not a declaration: ${d.type}`);
  const names = d.declarators.map((x) => {
    const size = x.arraySize === null ? "" : sexpr(x.arraySize);
    const array = x.isArray ? `[${size}]` : "";
    return x.init === null ? `${x.name}${array}` : `${x.name}${array}=${sexpr(x.init)}`;
  });
  return `${d.isConst ? "const " : ""}${typeText(d.baseType)} ${names.join(", ")}`;
}

describe("parse: declarations", () => {
  it.each([
    ["float x;", "float x"],
    ["int a = 1, b, c = a + 2;", "int a=1, b, c=(+ a 2)"],
    ["vector v, a[] = {{1,2,3}, {2,3,4}};", "vector v, a[]={{1 2 3} {2 3 4}}"],
    ["string names[4];", "string names[4]"],
    ["float[] w = {1, 2};", "float[] w={1 2}"],
    ["const float k = 2.5;", "const float k=2.5"],
    ["matrix3 m = ident();", "matrix3 m=(call ident)"],
    ["vector2 uv; vector4 q;", "vector2 uv"],
    ["dict d;", "dict d"],
    ["point p = 1;", "point p=1"],
    ["mystruct s = mystruct(1, 2);", "mystruct s=(call mystruct 1 2)"],
    ["mystruct items[];", "mystruct items[]"],
    ["mystruct[] items;", "mystruct[] items"],
  ])("%s", (source, text) => {
    const [first] = statements(source);
    expect(declText(first as Statement)).toBe(text);
  });

  it("gives declarators ranges from name to initializer", () => {
    const d = statement("int a, bb = 12;") as Declaration;
    expect(d.range).toMatchObject({ start: { offset: 0 }, end: { offset: 15 } });
    expect(d.declarators[1]).toMatchObject({
      nameRange: { start: { offset: 7 }, end: { offset: 9 } },
      range: { start: { offset: 7 }, end: { offset: 14 } },
    });
  });

  it("takes a type-named call at statement start as an expression", () => {
    expect(statement("vector(1);")).toMatchObject({ type: "ExpressionStatement", expression: { type: "Call", callee: "vector" } });
  });

  it("takes `name name` as a struct-typed declaration and `name = …` as an expression", () => {
    expect(statement("foo bar;")).toMatchObject({ type: "Declaration", baseType: { name: "foo" } });
    expect(statement("foo = bar;")).toMatchObject({ type: "ExpressionStatement" });
    expect(statement("foo[] = bar;".replace("[]", "[0]"))).toMatchObject({ type: "ExpressionStatement" });
  });
});

describe("parse: attribute declarations", () => {
  it("parses a type keyword followed by a binding", () => {
    expect(statement("float @mass = 1;")).toMatchObject({
      type: "AttributeDeclaration",
      valueType: { name: "float", isArray: false },
      declarators: [{ binding: { type: "Binding", name: "mass", prefix: null }, init: { type: "IntLiteral", value: 1 } }],
    });
  });

  it("parses array types, lists and missing initializers", () => {
    const s = statement("int[] @ids, @count = 2;");
    expect(s).toMatchObject({
      type: "AttributeDeclaration",
      valueType: { name: "int", isArray: true },
      declarators: [{ binding: { name: "ids" }, init: null }, { binding: { name: "count" } }],
    });
  });

  it("distinguishes declarations from expression statements on bindings", () => {
    expect(statement("@mass = 1;")).toMatchObject({ type: "ExpressionStatement" });
    expect(statement("vector @Cd;")).toMatchObject({ type: "AttributeDeclaration" });
  });
});

describe("parse: control flow", () => {
  it("parses if / else if / else", () => {
    const s = statement("if (a) x = 1; else if (b) { x = 2; } else x = 3;");
    expect(s).toMatchObject({
      type: "If",
      test: { type: "Identifier", name: "a" },
      consequent: { type: "ExpressionStatement" },
      alternate: {
        type: "If",
        consequent: { type: "Block", body: [{ type: "ExpressionStatement" }] },
        alternate: { type: "ExpressionStatement" },
      },
    });
  });

  it("binds a dangling else to the nearest if", () => {
    expect(statement("if (a) if (b) x; else y;")).toMatchObject({
      type: "If",
      alternate: null,
      consequent: { type: "If", alternate: { type: "ExpressionStatement" } },
    });
  });

  it("parses for with a declaration, an expression or nothing", () => {
    expect(statement("for (int i = 0, j = 1; i < n; i++) x += i;")).toMatchObject({
      type: "For",
      init: { type: "Declaration", declarators: [{ name: "i" }, { name: "j" }] },
      test: { type: "Binary", operator: "<" },
      update: { type: "Update", prefix: false },
      body: { type: "ExpressionStatement" },
    });
    expect(statement("for (i = 0; ; ) {}")).toMatchObject({
      type: "For",
      init: { type: "Assignment" },
      test: null,
      update: null,
      body: { type: "Block", body: [] },
    });
    expect(statement("for (;;) break;")).toMatchObject({ type: "For", init: null, body: { type: "Break" } });
  });

  it("parses foreach in every form", () => {
    expect(statement("foreach (x; arr) s += x;")).toMatchObject({
      type: "Foreach",
      index: null,
      value: { name: "x", valueType: null },
      iterable: { type: "Identifier", name: "arr" },
    });
    expect(statement("foreach (i, x; arr) ;")).toMatchObject({
      index: { name: "i", valueType: null },
      value: { name: "x", valueType: null },
      body: { type: "EmptyStatement" },
    });
    expect(statement("foreach (vector v; vs) {}")).toMatchObject({
      index: null,
      value: { name: "v", valueType: { name: "vector" } },
    });
    expect(statement("foreach (int i; vector v; vs) {}")).toMatchObject({
      index: { name: "i", valueType: { name: "int" } },
      value: { name: "v", valueType: { name: "vector" } },
      iterable: { name: "vs" },
    });
    expect(statement("foreach (int i, float w; f[]@w) {}")).toMatchObject({
      index: { name: "i", valueType: { name: "int" } },
      value: { name: "w", valueType: { name: "float" } },
      iterable: { type: "Binding", isArray: true },
    });
    expect(statement("foreach (i; x; arr) {}")).toMatchObject({ index: { name: "i" }, value: { name: "x" } });
    expect(statement("foreach (mystruct s; list) {}")).toMatchObject({ value: { valueType: { name: "mystruct" } } });
    expect(statement("foreach (x; f(a)) {}")).toMatchObject({ iterable: { type: "Call" } });
  });

  it("parses while, do-while, break, continue, return", () => {
    expect(statement("while (i < 3) { i++; continue; }")).toMatchObject({
      type: "While",
      body: { body: [{ type: "ExpressionStatement" }, { type: "Continue" }] },
    });
    expect(statement("do i++; while (i < 3);")).toMatchObject({
      type: "DoWhile",
      body: { type: "ExpressionStatement" },
      test: { type: "Binary" },
    });
    expect(statements("return; return x + 1;")).toMatchObject([
      { type: "Return", value: null },
      { type: "Return", value: { type: "Binary" } },
    ]);
  });

  it("parses empty statements and nested blocks", () => {
    expect(statements("; { ; { x; } }")).toMatchObject([
      { type: "EmptyStatement" },
      { type: "Block", body: [{ type: "EmptyStatement" }, { type: "Block", body: [{ type: "ExpressionStatement" }] }] },
    ]);
  });

  it("gives statements ranges through their last token", () => {
    const s = statement("if (a)\n  b;\nelse {\n  c;\n}");
    expect(s.range).toEqual({
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 5, column: 2, offset: 25 },
    });
  });
});

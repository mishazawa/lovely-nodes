// compileSnippet never throws: every input, however broken, deep or long, gives a
// program or problems (ADR 0002: compile problems are data, never exceptions).
import { describe, expect, it } from "vitest";
import { compileSnippet } from "./compile.js";
import { MAX_NESTING } from "./parse-cursor.js";
import { pointValue } from "./snippet.test-helpers.js";

const GARBAGE: readonly string[] = [
  "",
  "   \n\t ",
  "// only a comment",
  "/* unterminated",
  "\"unterminated",
  "R\"x(unterminated",
  "{",
  "}",
  "}}}{{{",
  "((((",
  "))))",
  "[[[]]]",
  "@",
  "@@@",
  "i@",
  "v@P.",
  "#",
  "#define",
  "#define F(",
  "#define F(x) F(x)\nF(1);",
  "#if\n#else\n#else\n#endif\n#endif",
  "#include <nothing>",
  "\\",
  "\u0000\u0001\u0002",
  "😀 é ∑",
  "int int int;",
  "struct { } ;",
  "struct S { S s; };",
  "void f() { return f(); }",
  "for (;;",
  "foreach (",
  "do ; while",
  "x = = = 1;",
  "1 ? : ;",
  "->->->",
  "a[1:2:3:4]",
  "99999999999999999999999999;",
  "1e999999;",
  "0x;",
  "int a[] = {;",
  "dict d; d[",
  "printf(",
  "ch(",
  "this->x;",
  "return return;",
  "break; continue;",
  "export const function int f(;",
  "(".repeat(20000),
  "(".repeat(20000) + "1" + ")".repeat(20000) + ";",
  "{".repeat(20000) + "}".repeat(20000),
  "i@a = " + "-".repeat(20000) + "1;",
  "i@a = " + Array.from({ length: 20000 }, () => "1").join(" + ") + ";",
  "int x; " + "x = ".repeat(20000) + "1;",
  "if (1) ".repeat(20000) + "i@a = 1;",
  "v@P" + ".x".repeat(20000) + ";",
  "#define A(x) (x+x)\ni@a = " + "A(".repeat(30) + "1" + ")".repeat(30) + ";",
];

describe("compileSnippet never throws", () => {
  it.each(GARBAGE.map((source) => [source.length > 40 ? `${source.slice(0, 40)}… (${source.length})` : source, source]))(
    "%j",
    (_, source) => {
      const result = compileSnippet(source);
      if (!result.ok) expect(result.problems.some((p) => p.severity === "error")).toBe(true);
    },
  );

  it("nesting past the limit is one problem at the place it happens", () => {
    const depth = MAX_NESTING + 10;
    const source = "i@a = " + "(".repeat(depth) + "1" + ")".repeat(depth) + ";";
    const result = compileSnippet(source);
    expect(result.ok).toBe(false);
    expect(result.problems.map((p) => p.message)).toEqual([`nested too deeply (more than ${MAX_NESTING} levels)`]);
    expect(result.problems[0]?.range.start.line).toBe(1);
  });

  it("nesting well inside the limit compiles and runs", () => {
    const depth = 100;
    expect(pointValue("i@a = " + "(".repeat(depth) + "1" + ")".repeat(depth) + ";", "a")).toBe(1);
    expect(pointValue("i@a = 0; " + "{".repeat(depth) + "i@a = 2;" + "}".repeat(depth), "a")).toBe(2);
    expect(pointValue("i@a = " + Array.from({ length: 200 }, () => "1").join(" + ") + ";", "a")).toBe(200);
  });

  it("a very long line (a pasted data array) compiles", () => {
    const values = Array.from({ length: 60000 }, (_, i) => String(i % 10));
    expect(pointValue(`int data[] = {${values.join(",")}}; i@a = len(data);`, "a")).toBe(60000);
  });
});

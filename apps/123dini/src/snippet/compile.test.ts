import { describe, expect, it } from "vitest";
import { compileSnippet } from "./compile.js";
import { pointValue } from "./snippet.test-helpers.js";

describe("compileSnippet", () => {
  it("runs the whole pipeline and lists the bindings", () => {
    const result = compileSnippet("#define LIFT 2\n@P.y += LIFT;");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.program.bindings.map((b) => [b.name, b.read, b.written])).toEqual([["P", true, true]]);
    expect(result.program.bindings[0]?.range.start).toEqual({ line: 2, column: 1, offset: 15 });
    expect(result.program.js).toContain("function element");
  });

  it("math.h macros are always there", () => {
    expect(pointValue("f@a = M_PI;", "a")).toEqual([Math.fround(Math.PI)]);
  });

  it("preprocessor problems come back with source positions", () => {
    const result = compileSnippet("int a = 1;\n#error stop here\n");
    expect(result.ok).toBe(false);
    expect(result.problems.map((p) => [p.message, p.range.start.line])).toEqual([["#error stop here", 2]]);
  });

  it("parse problems stop before checking", () => {
    const result = compileSnippet("int a = ;\nb = 2;");
    expect(result.ok).toBe(false);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.range.start.line).toBe(1);
  });

  it("check problems with ranges in the source; CRLF line ends count as one", () => {
    const source = "int a = 1;\r\nfloat b = nope;";
    const result = compileSnippet(source);
    expect(result.ok).toBe(false);
    const problem = result.problems[0];
    expect(problem?.message).toBe("'nope' is not declared");
    expect(problem === undefined ? "" : source.slice(problem.range.start.offset, problem.range.end.offset)).toBe("nope");
    expect(problem?.range.start).toEqual({ line: 2, column: 11, offset: 22 });
  });

  it("warnings do not stop a compile", () => {
    const result = compileSnippet("int a = 1.5;");
    expect(result.ok).toBe(true);
    expect(result.problems.map((p) => p.severity)).toEqual(["warning"]);
  });

  it("#pragma c++rawstrings 0 turns raw strings off", () => {
    expect(compileSnippet('#pragma c++rawstrings 0\ns@a = R"x(a)x";').ok).toBe(false);
    expect(pointValue('#pragma c++rawstrings 1\ns@a = R"x(a\\b)x";', "a")).toBe("a\\b");
  });

  it("a recompile of the same snippet reuses the built function", () => {
    const first = compileSnippet("f@cache_test_a = 1;");
    const second = compileSnippet("f@cache_test_a = 1;");
    expect(first.ok && second.ok && first.program.factory === second.program.factory).toBe(true);
    const other = compileSnippet("f@cache_test_a = 2;");
    expect(other.ok && first.ok && other.program.factory !== first.program.factory).toBe(true);
    // Attribute names are not in the generated code: the same code shares one function.
    const renamed = compileSnippet("f@cache_test_b = 1;");
    expect(renamed.ok && first.ok && renamed.program.factory === first.program.factory).toBe(true);
  });

  it("the cache is bounded: an entry not used for a while is rebuilt", () => {
    const first = compileSnippet("f@bounded = -1;");
    for (let i = 0; i < 100; i++) compileSnippet(`f@bounded_${i} = ${i};`);
    const again = compileSnippet("f@bounded = -1;");
    expect(first.ok && again.ok && first.program.factory !== again.program.factory).toBe(true);
  });

  it("identifiers that are JS keywords are safe", () => {
    expect(pointValue("int new = 2; int var = 3; int typeof = 4; int h = 1; int ctx = 0; i@a = new * var + typeof + h + ctx;", "a")).toBe(11);
  });
});

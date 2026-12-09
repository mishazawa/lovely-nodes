import { describe, expect, it } from "vitest";
import { preprocess, type PreprocessProblem } from "./preprocess.js";

const lines = (...source: string[]): string => source.join("\n");

/** Output lines with surrounding spaces trimmed, for compact assertions. */
function outputLines(source: string, defines?: Record<string, string>): string[] {
  const result = preprocess(source, defines === undefined ? {} : { defines });
  return result.text.split("\n").map((line) => line.trim());
}

function errors(source: string): PreprocessProblem[] {
  return preprocess(source).problems.filter((problem) => problem.severity === "error");
}

describe("preprocess: plain text", () => {
  it("passes text without directives through unchanged", () => {
    const source = lines("float x = 1;", "  @P.y += x; // up", "/* block */ i@id = 2;");
    const result = preprocess(source);
    expect(result.text).toBe(source);
    expect(result.lineMap).toEqual([1, 2, 3]);
    expect(result.problems).toEqual([]);
    expect(result.pragmas).toEqual([]);
  });

  it("handles the empty source and CRLF line endings", () => {
    expect(preprocess("").text).toBe("");
    expect(preprocess("a;\r\nb;").text).toBe("a;\nb;");
  });
});

describe("preprocess: line continuations and the line map", () => {
  it("joins continued lines and leaves empty lines in their place", () => {
    const result = preprocess(lines("float x = 1 + \\", "2;", "y = 3;"));
    expect(result.text).toBe(lines("float x = 1 + 2;", "", "y = 3;"));
    expect(result.lineMap).toEqual([1, 2, 3]);
  });

  it("joins a continued #define and maps the following lines", () => {
    const result = preprocess(lines("#define SUM(a, b) \\", "  ((a) + \\", "   (b))", "x = SUM(1, 2);"));
    expect(result.text.split("\n")).toHaveLength(4);
    expect(result.text.split("\n")[3]).toBe("x = ((1) +    (2));");
    expect(result.lineMap).toEqual([1, 2, 3, 4]);
  });

  it("keeps line numbers after a macro call spread over lines", () => {
    const result = preprocess(lines("#define ADD(a, b) a + b", "x = ADD(1,", "  2);", "y = __LINE__;"));
    // The expansion sits on the call's first line; what follows `)` keeps its own line.
    expect(result.text.split("\n")).toEqual(["", "x = 1 + 2", ";", "y = 4;"]);
  });

  it("keeps a block comment's newlines inside a directive", () => {
    const result = preprocess(lines("#define A 1 /* a", "comment */", "x = A;"));
    expect(result.text).toBe(lines("", "", "x = 1;"));
  });
});

describe("preprocess: #define and expansion", () => {
  it("expands object-like macros on identifiers only", () => {
    const out = outputLines(lines("#define N 10", "int a = N; int NN = N2 + N;"));
    expect(out[1]).toBe("int a = 10; int NN = N2 + 10;");
  });

  it("does not expand inside numbers", () => {
    expect(outputLines(lines("#define e 5", "float f = 1e3 + e;"))[1]).toBe("float f = 1e3 + 5;");
  });

  it("makes a macro function-like only when ( follows the name directly", () => {
    const out = outputLines(lines("#define F(x) [x]", "#define G (x) [x]", "F(1); G;"));
    expect(out[2]).toBe("[1]; (x) [x];");
  });

  it("leaves a function-like macro name without ( alone", () => {
    expect(outputLines(lines("#define F(x) x", "int F = 1;"))[1]).toBe("int F = 1;");
  });

  it("collects arguments with nested parentheses and strings", () => {
    const out = outputLines(lines("#define FIRST(a, b) a", 'FIRST(f(1, 2), ","); FIRST("a,b", (c, d));'));
    expect(out[1]).toBe('f(1, 2); "a,b";');
  });

  it("splits arguments at commas inside braces, as C", () => {
    const result = preprocess(lines("#define ONE(a) a", "ONE({1, 2});"));
    expect(result.problems).toEqual([
      { severity: "error", message: "macro 'ONE' takes 1 argument, got 2", line: 2, column: 1 },
    ]);
  });

  it("expands arguments before substitution and rescans the result", () => {
    const out = outputLines(
      lines("#define TWO 2", "#define SQ(x) ((x) * (x))", "#define ID(x) x", "a = SQ(TWO); b = ID(SQ)(3);"),
    );
    expect(out[3]).toBe("a = ((2) * (2)); b = ((3) * (3));");
  });

  it("does not expand a macro inside its own expansion", () => {
    const out = outputLines(lines("#define x x + 1", "#define A B", "#define B A", "y = x; z = A;"));
    expect(out[3]).toBe("y = x + 1; z = A;");
  });

  it("supports macros with no parameters", () => {
    expect(outputLines(lines("#define NOW() 42", "t = NOW();"))[1]).toBe("t = 42;");
  });

  it("stringizes with #", () => {
    const out = outputLines(lines('#define STR(x) #x', 'a = STR( foo  +  "b\\n" );'));
    expect(out[1]).toBe('a = "foo + \\"b\\\\n\\"";');
  });

  it("pastes with ##, including empty arguments", () => {
    const out = outputLines(
      lines("#define CAT(a, b) a ## b", "#define VAR(n) var_ ## n", "CAT(foo, bar); VAR(2); CAT(, x); CAT(y, );"),
    );
    expect(out[2]).toBe("foobar; var_2; x; y;");
  });

  it("does not expand pasted operands before pasting", () => {
    const out = outputLines(lines("#define N 1", "#define CAT(a, b) a ## b", "CAT(N, 2); CAT(N, N);"));
    expect(out[2]).toBe("N2; NN;");
  });

  it("warns on a different redefinition, not on an identical one", () => {
    const same = preprocess(lines("#define A 1", "#define A  1"));
    expect(same.problems).toEqual([]);
    const different = preprocess(lines("#define A 1", "#define A 2", "x = A;"));
    expect(different.problems).toEqual([{ severity: "warning", message: "macro 'A' redefined", line: 2, column: 1 }]);
    expect(different.text.split("\n")[2]).toBe("x = 2;");
  });

  it("reports bad definitions", () => {
    expect(errors("#define")[0]?.message).toBe("#define needs a macro name");
    expect(errors("#define 1 2")[0]?.message).toBe("macro name must be an identifier, not '1'");
    expect(errors("#define F(a, a) a")[0]?.message).toBe("duplicate macro parameter 'a'");
    expect(errors("#define F(...) 1")[0]?.message).toBe("variadic macros are not supported");
    expect(errors("#define F(a) #b")[0]?.message).toBe("'#' must be followed by a macro parameter");
    expect(errors("#define F(a) a ##")[0]?.message).toBe("'##' cannot be at the end of a macro body");
  });

  it("reports an unterminated call and leaves the text as written", () => {
    const result = preprocess(lines("#define F(x) x", "y = F(1;"));
    expect(result.problems).toEqual([
      { severity: "error", message: "unterminated call to macro 'F'", line: 2, column: 5 },
    ]);
    expect(result.text.split("\n")[1]).toBe("y = F(1;");
  });

  it("removes a macro with #undef", () => {
    expect(outputLines(lines("#define A 1", "a = A;", "#undef A", "b = A;"))).toEqual(["", "a = 1;", "", "b = A;"]);
  });

  it("takes defines from the options", () => {
    expect(outputLines("x = SIZE;", { SIZE: "4" })).toEqual(["x = 4;"]);
    const bad = preprocess("", { defines: { "1x": "2" } });
    expect(bad.problems).toEqual([{ severity: "error", message: "invalid macro name '1x' in defines", line: 0, column: 0 }]);
  });
});

describe("preprocess: where macros do not expand", () => {
  it("not inside string literals", () => {
    const source = lines("#define P Q", "s = \"P\" + 'P' + r\"P\" + R\"x(P)x\";");
    expect(outputLines(source)[1]).toBe("s = \"P\" + 'P' + r\"P\" + R\"x(P)x\";");
  });

  it("not inside comments, and comments pass through", () => {
    const source = lines("#define P Q", "a = P; // P", "/* P", "#define P R", "P */ b = P;");
    expect(preprocess(source).text).toBe(lines("", "a = Q; // P", "/* P", "#define P R", "P */ b = Q;"));
  });

  it("not inside a multi-line raw string, and no directives there", () => {
    const source = lines("#define P Q", 's = R"(P', "#undef P", ')"; t = P;');
    expect(preprocess(source).text).toBe(lines("", 's = R"(P', "#undef P", ')"; t = Q;'));
  });

  it("not for attribute names after @ or after a type prefix", () => {
    const source = lines("#define P pos", "#define v vel", "#define i idx", "@P = v@P + P; i[]@P = v;");
    expect(outputLines(source)[3]).toBe("@P = v@P + pos; i[]@P = vel;");
  });

  it("not for an attribute name produced by a macro", () => {
    const out = outputLines(lines("#define P pos", "#define ATTR(n) @n", "ATTR(P) = 1;"));
    expect(out[2]).toBe("@P = 1;");
  });

  it("not for partial identifiers", () => {
    expect(outputLines(lines("#define AB 1", "ABC = AB_ + xAB;"))[1]).toBe("ABC = AB_ + xAB;");
  });

  it("not in comments inside macro arguments, which become a space", () => {
    const source = lines("#define F(a, b) a b", "x = F(1 /* c */, // d", "2);");
    expect(preprocess(source).text).toBe(lines("", "x = 1 2", ";"));
  });
});

describe("preprocess: predefined macros", () => {
  it("defines __vex, the version, __LINE__ and __FILE__", () => {
    const out = outputLines(lines("a = __vex;", "b = __vex_major * 100 + __vex_minor;", "c = __LINE__;", "d = __FILE__;"));
    expect(out).toEqual(["a = 1;", "b = 20 * 100 + 5;", "c = 3;", 'd = "snippet";']);
  });

  it("gives __LINE__ in a macro the line of the call", () => {
    expect(outputLines(lines("#define HERE __LINE__", "", "x = HERE;"))[2]).toBe("x = 3;");
  });

  it("defines the math.h macros with or without the include", () => {
    const out = outputLines(lines("#include <math.h>", '#include "math.h"', "a = M_PI; b = M_TOLERANCE;", "c = M_SQRT1_2;"));
    expect(out).toEqual(["", "", "a = 3.14159265358979323846; b = 0.0001;", "c = 0.70710678118654752440;"]);
    expect(preprocess("#include <math.h>").problems).toEqual([]);
    for (const name of ["M_TWO_PI", "M_PI_2", "M_PI_4", "M_1_PI", "M_2_PI", "M_E", "M_LN2", "M_LN10", "M_LOG2E", "M_LOG10E", "M_SQRT2"]) {
      expect(outputLines(name)[0]).toMatch(/^\d\.\d{19,20}$/);
    }
  });

  it("reports other includes", () => {
    expect(preprocess(lines("", '#include "voplib.h"')).problems).toEqual([
      { severity: "error", message: 'includes are not supported: "voplib.h"', line: 2, column: 1 },
    ]);
  });
});

describe("preprocess: conditionals", () => {
  it("#ifdef, #ifndef, #else, #endif", () => {
    const source = lines(
      "#define A",
      "#ifdef A",
      "a;",
      "#else",
      "not_a;",
      "#endif",
      "#ifndef B",
      "no_b;",
      "#endif",
    );
    expect(outputLines(source)).toEqual(["", "", "a;", "", "", "", "", "no_b;", ""]);
  });

  it("#if with defined, macros and arithmetic", () => {
    const source = lines(
      "#define LEVEL 3",
      "#if defined(LEVEL) && LEVEL >= 2 && !defined UNKNOWN",
      "yes;",
      "#endif",
      "#if UNKNOWN_IDENT || (LEVEL - 3)",
      "no;",
      "#endif",
      "#if __vex_major >= 20 && 0x10 == 16 && 0b11 == 3 && 010 == 8 && 1_000 == 1000",
      "yes2;",
      "#endif",
    );
    expect(preprocess(source).text.split("\n").filter((line) => line !== "")).toEqual(["yes;", "yes2;"]);
  });

  it("#elif picks the first true branch", () => {
    const choose = (n: number): string[] =>
      preprocess(lines(`#define N ${n}`, "#if N == 1", "one;", "#elif N == 2", "two;", "#elif N >= 2", "many;", "#else", "none;", "#endif"))
        .text.split("\n")
        .filter((line) => line !== "");
    expect(choose(1)).toEqual(["one;"]);
    expect(choose(2)).toEqual(["two;"]);
    expect(choose(5)).toEqual(["many;"]);
    expect(choose(0)).toEqual(["none;"]);
  });

  it("nests, and skips inner conditionals of a skipped region entirely", () => {
    const source = lines(
      "#if 1",
      "  #if 0",
      "    a;",
      "  #elif 1",
      "    b;",
      "  #endif",
      "#else",
      "  #if 1",
      "    c;",
      "  #else",
      "    d;",
      "  #endif",
      "  #bogus directive",
      "  #include <other.h>",
      "  #if 1/0",
      "  #endif",
      "#endif",
      "e;",
    );
    const result = preprocess(source);
    expect(result.problems).toEqual([]);
    expect(result.text.split("\n").map((line) => line.trim()).filter((line) => line !== "")).toEqual(["b;", "e;"]);
    expect(result.lineMap).toHaveLength(18);
  });

  it("does not define or report inside a skipped region", () => {
    const result = preprocess(lines("#if 0", "#define A 1", "#error nope", "#pragma opname x", "#endif", "A;"));
    expect(result.problems).toEqual([]);
    expect(result.pragmas).toEqual([]);
    expect(result.text.split("\n")[5]).toBe("A;");
  });

  it("reports unbalanced conditionals at the right lines", () => {
    expect(errors(lines("x;", "#endif"))).toEqual([{ severity: "error", message: "#endif without #if", line: 2, column: 1 }]);
    expect(errors(lines("#else"))[0]?.message).toBe("#else without #if");
    expect(errors(lines("x;", "  #ifdef A", "y;"))).toEqual([
      { severity: "error", message: "#if without #endif", line: 2, column: 3 },
    ]);
    expect(errors(lines("#if 1", "#else", "#else", "#endif"))).toEqual([
      { severity: "error", message: "#else after #else", line: 3, column: 1 },
    ]);
    expect(errors(lines("#if 1", "#else", "#elif 1", "#endif"))[0]?.message).toBe("#elif after #else");
  });

  it("reports bad #if expressions", () => {
    expect(errors(lines("", "#if 1 / 0", "#endif"))).toEqual([
      { severity: "error", message: "division by zero in #if", line: 2, column: 7 },
    ]);
    expect(errors(lines("#if", "#endif"))[0]?.message).toBe("#if with no expression");
    expect(errors(lines("#if 1.5", "#endif"))[0]?.message).toBe(
      "floating-point value '1.5' in #if: only integers are allowed",
    );
    expect(errors(lines("#if defined(", "#endif"))[0]?.message).toBe("'defined' needs a macro name");
    expect(errors(lines("#ifdef", "#endif"))[0]?.message).toBe("#ifdef needs a macro name");
  });

  it("warns about extra tokens after #endif", () => {
    expect(preprocess(lines("#ifdef A", "#endif A")).problems).toEqual([
      { severity: "warning", message: "extra tokens after #endif", line: 2, column: 8 },
    ]);
  });
});

describe("preprocess: other directives", () => {
  it("records pragmas and removes them", () => {
    const result = preprocess(lines("#pragma c++rawstrings", "x;", "  #  pragma opname   \"my op\"  // c", "#pragma label a \"A\""));
    expect(result.text).toBe(lines("", "x;", "", ""));
    expect(result.pragmas).toEqual([
      { name: "c++rawstrings", args: "", line: 1 },
      { name: "opname", args: '"my op"', line: 3 },
      { name: "label", args: 'a "A"', line: 4 },
    ]);
  });

  it("reports #error with its message", () => {
    expect(errors(lines("x;", "#error too  many")).at(0)).toEqual({
      severity: "error",
      message: "#error too  many",
      line: 2,
      column: 1,
    });
  });

  it("reports unknown directives and accepts the null directive", () => {
    expect(errors(lines("#", "#line 4"))).toEqual([
      { severity: "error", message: "unknown directive '#line'", line: 2, column: 1 },
    ]);
  });

  it("does not take # inside a line or inside a block comment as a directive", () => {
    const source = lines("a = b # c;", "/*", "#error no", "*/");
    expect(preprocess(source).problems).toEqual([]);
    expect(preprocess(source).text).toBe(source);
  });
});

import { describe, expect, it } from "vitest";
import { lex } from "./lex.js";
import type { Token } from "./tokens.js";

/** Tokens without eof. */
function tokensOf(source: string, options = {}): Token[] {
  const { tokens } = lex(source, options);
  return tokens.slice(0, -1);
}

function only(source: string): Token {
  const tokens = tokensOf(source);
  expect(tokens).toHaveLength(1);
  return tokens[0] as Token;
}

function messages(source: string, options = {}): string[] {
  return lex(source, options).problems.map((p) => p.message);
}

function texts(source: string): string[] {
  return tokensOf(source).map((t) => t.text);
}

describe("lex: integers", () => {
  it.each([
    ["0", 0],
    ["42", 42],
    ["1_000_000", 1000000],
    ["0x31", 0x31],
    ["0XfF", 255],
    ["0xFF_FF", 0xffff],
    ["0b1001", 9],
    ["0B1_0", 2],
    ["0212", 0o212],
    ["017", 15],
  ])("%s", (source, value) => {
    expect(only(source)).toMatchObject({ type: "int", value, text: source });
    expect(messages(source)).toEqual([]);
  });

  it("reports bad digits and separators but still yields a token", () => {
    expect(only("09")).toMatchObject({ type: "int" });
    expect(messages("09")).toEqual(["invalid digit in octal literal"]);
    expect(messages("0b102")).toEqual(["invalid digit in binary literal"]);
    expect(messages("0x")).toEqual(["expected digits after '0x'"]);
    expect(messages("1__0")).toEqual(["misplaced digit separator '_'"]);
    expect(messages("10_")).toEqual(["misplaced digit separator '_'"]);
    expect(messages("12abc")).toEqual(["invalid suffix 'abc' on number"]);
    expect(texts("12abc")).toEqual(["12abc"]);
  });
});

describe("lex: floats", () => {
  it.each([
    ["1.", 1],
    [".5", 0.5],
    ["21.3", 21.3],
    ["1e-3", 0.001],
    ["2.5E+2", 250],
    ["3e2", 300],
    ["0.000_000_1", 1e-7],
    ["1_000.5", 1000.5],
    ["09.5", 9.5],
  ])("%s", (source, value) => {
    const token = only(source);
    expect(token.type).toBe("float");
    expect(token.type === "float" && token.value).toBeCloseTo(value, 12);
    expect(messages(source)).toEqual([]);
  });

  it("does not take a member access on an identifier for a float", () => {
    expect(texts("v.x")).toEqual(["v", ".", "x"]);
    expect(texts("a.5")).toEqual(["a", ".5"]);
  });

  it("leaves 'e' without digits as a suffix error", () => {
    expect(messages("1e")).toEqual(["invalid suffix 'e' on number"]);
  });
});

describe("lex: strings", () => {
  it.each([
    [`"hello"`, "hello"],
    [`'hi'`, "hi"],
    [`"a\\nb\\tc"`, "a\nb\tc"],
    [`"q\\"q\\'"`, `q"q'`],
    [`'\\\\'`, "\\"],
    [`"\\r\\0"`, "\r\0"],
    [`"\\x41\\x4a"`, "AJ"],
    [`"\\d+"`, "\\d+"],
    [`"\\xZ"`, "\\xZ"],
    [`'it"s'`, `it"s`],
  ])("%s", (source, value) => {
    expect(only(source)).toMatchObject({ type: "string", value });
    expect(messages(source)).toEqual([]);
  });

  it("concatenates adjacent literals, across whitespace and comments", () => {
    const token = only(`"ab" 'cd' /* x */ "ef"`);
    expect(token).toMatchObject({ type: "string", value: "abcdef", text: `"ab" 'cd' /* x */ "ef"` });
    expect(token.range.start.offset).toBe(0);
    expect(token.range.end.offset).toBe(22);
  });

  it("reads r-strings without escapes", () => {
    expect(only(`r"a\\nb"`)).toMatchObject({ type: "string", value: "a\\nb" });
    expect(only(`r'x\\'`)).toMatchObject({ type: "string", value: "x\\" });
  });

  it("reads C++ raw strings, multiline, with and without a delimiter", () => {
    expect(only(`R"(a "quoted"\nline)"`)).toMatchObject({ type: "string", value: `a "quoted"\nline` });
    expect(only(`R"xy(a)" )xy"`)).toMatchObject({ type: "string", value: `a)" ` });
    expect(messages(`R"(a)"`)).toEqual([]);
  });

  it("lexes R as an identifier when C++ raw strings are off", () => {
    expect(tokensOf(`R"(a)"`, { cppRawStrings: false }).map((t) => t.type)).toEqual(["identifier", "string"]);
  });

  it("accepts a 16-character delimiter and rejects a longer one", () => {
    expect(only(`R"abcdefghijklmnop(x)abcdefghijklmnop"`)).toMatchObject({ type: "string", value: "x" });
    expect(messages(`R"abcdefghijklmnopq(x)abcdefghijklmnopq"`)[0]).toContain("invalid raw string delimiter");
  });

  it("reports unterminated strings and raw strings", () => {
    expect(messages(`"abc`)).toEqual(["unterminated string"]);
    expect(messages(`"abc\nx"`)).toContain("unterminated string");
    expect(messages(`R"(abc`)).toEqual(["unterminated raw string"]);
  });
});

describe("lex: words", () => {
  it("separates keywords from identifiers", () => {
    expect(tokensOf("float floaty function _x9 foreach this")).toMatchObject([
      { type: "keyword", value: "float" },
      { type: "identifier", value: "floaty" },
      { type: "keyword", value: "function" },
      { type: "identifier", value: "_x9" },
      { type: "keyword", value: "foreach" },
      { type: "identifier", value: "this" },
    ]);
  });

  it("knows every keyword of vex/lang", () => {
    const words =
      "break bsdf char color const continue do dict else export false float for forpoints foreach gather hpoint if illuminance import int integer matrix matrix2 matrix3 normal point return string struct true typedef union vector vector2 vector4 void while function";
    for (const token of tokensOf(words)) expect(token.type).toBe("keyword");
  });
});

describe("lex: attribute bindings", () => {
  it.each([
    ["@P", null, false, "P"],
    ["v@Cd", "v", false, "Cd"],
    ["f@mass", "f", false, "mass"],
    ["i[]@pts", "i", true, "pts"],
    ["f[]@w", "f", true, "w"],
    ["s@name", "s", false, "name"],
    ["u@uv", "u", false, "uv"],
    ["p@orient", "p", false, "orient"],
    ["2@m", "2", false, "m"],
    ["3@xform", "3", false, "xform"],
    ["4@t", "4", false, "t"],
    ["d@data", "d", false, "data"],
    ["@opinput1_P", null, false, "opinput1_P"],
    ["@group_top", null, false, "group_top"],
  ])("%s", (source, prefix, isArray, name) => {
    expect(only(source)).toMatchObject({ type: "binding", prefix, isArray, name, text: source });
  });

  it("lexes 2@x as a binding, not a number", () => {
    expect(tokensOf("x*2@x").map((t) => t.type)).toEqual(["identifier", "punct", "binding"]);
  });

  it("keeps operators before bindings", () => {
    expect(texts("a*@P.y")).toEqual(["a", "*", "@P", ".", "y"]);
  });

  it("does not take a prefix letter inside an identifier", () => {
    expect(texts("of@x")).toEqual(["of", "@x"]);
    expect(texts("i[0]")).toEqual(["i", "[", "0", "]"]);
  });

  it("reports '@' without a name", () => {
    expect(messages("@ + 1")).toEqual(["expected an attribute name after '@'"]);
  });
});

describe("lex: operators and comments", () => {
  it("takes the longest operator", () => {
    expect(texts("a->b ++ -- += -= *= /= %= &= |= ^= == != ~= <= >= && || ? : ~ !")).toEqual(
      "a -> b ++ -- += -= *= /= %= &= |= ^= == != ~= <= >= && || ? : ~ !".split(" "),
    );
    expect(texts("a+++b")).toEqual(["a", "++", "+", "b"]);
  });

  it("skips comments", () => {
    expect(texts("a // line\n/* block\n */ b")).toEqual(["a", "b"]);
  });

  it("reports an unterminated block comment", () => {
    expect(messages("a /* x")).toEqual(["unterminated comment"]);
  });

  it("reports unknown characters and keeps going", () => {
    const result = lex("a # b $");
    expect(result.tokens.map((t) => t.text)).toEqual(["a", "b", ""]);
    expect(result.problems.map((p) => p.message)).toEqual(["unexpected character '#'", "unexpected character '$'"]);
  });
});

describe("lex: ranges", () => {
  it("gives 1-based lines and columns and 0-based offsets", () => {
    const [a, plus, b] = tokensOf("a\n  +\tbb");
    expect(a?.range).toEqual({ start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 2, offset: 1 } });
    expect(plus?.range.start).toEqual({ line: 2, column: 3, offset: 4 });
    expect(b?.range).toEqual({ start: { line: 2, column: 5, offset: 6 }, end: { line: 2, column: 7, offset: 8 } });
  });

  it("ends with an empty eof token at the end of the source", () => {
    const { tokens } = lex("x\n");
    expect(tokens[tokens.length - 1]).toMatchObject({
      type: "eof",
      range: { start: { line: 2, column: 1, offset: 2 }, end: { offset: 2 } },
    });
  });

  it("puts problems where they are", () => {
    const [problem] = lex('x = "ab').problems;
    expect(problem?.range.start).toEqual({ line: 1, column: 5, offset: 4 });
    expect(problem?.severity).toBe("error");
  });
});

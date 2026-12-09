import { describe, expect, it } from "vitest";
import { parse } from "./parse.js";

function problemsOf(source: string): { message: string; line: number; column: number }[] {
  return parse(source).problems.map((p) => ({ message: p.message, line: p.range.start.line, column: p.range.start.column }));
}

describe("parse: programs", () => {
  it("parses an empty snippet", () => {
    const { program, problems } = parse("  // nothing\n");
    expect(problems).toEqual([]);
    expect(program).toMatchObject({ type: "Program", body: [] });
  });

  it("parses a typical wrangle", () => {
    const { program, problems } = parse(`
      float @mass = 1;
      vector up = {0, 1, 0};
      float h = chf("height");
      if (@P.y > h) {
        @Cd = set(1, 0, 0);
        i[]@nbrs = neighbours(0, @ptnum);
      }
      foreach (int n; i[]@nbrs) @mass += 0.5;
      s@name = sprintf("pt%d", @ptnum);
    `);
    expect(problems).toEqual([]);
    expect(program.body.map((s) => s.type)).toEqual([
      "AttributeDeclaration",
      "Declaration",
      "Declaration",
      "If",
      "Foreach",
      "ExpressionStatement",
    ]);
  });

  it("passes the raw-string option to the lexer", () => {
    expect(parse(`s = R"(x)";`).problems).toEqual([]);
    expect(parse(`s = R"(x)";`, { cppRawStrings: false }).problems.length).toBeGreaterThan(0);
  });

  it("covers the whole source with the program range", () => {
    const { program } = parse("x;\n");
    expect(program.range).toEqual({ start: { line: 1, column: 1, offset: 0 }, end: { line: 2, column: 1, offset: 3 } });
  });
});

describe("parse: error recovery", () => {
  it("reports several errors in one parse, each at its place", () => {
    const { program, problems } = parse("a = ;\nb = 2;\nc = (3;\nd = 4;");
    expect(problems.map((p) => [p.message, p.range.start.line, p.range.start.column])).toEqual([
      ["expected an expression, found ';'", 1, 5],
      ["expected ')' to close the parenthesis, found ';'", 3, 7],
    ]);
    expect(program.body.map((s) => s.type)).toEqual(["ExpressionStatement", "ExpressionStatement"]);
  });

  it("reports a missing ';' at the token that follows", () => {
    expect(problemsOf("x = 1\ny = 2;")).toEqual([{ message: "expected ';' after the expression, found 'y'", line: 2, column: 1 }]);
  });

  it("reports a missing ';' at the end of the snippet", () => {
    const [problem] = parse("x = 1").problems;
    expect(problem).toMatchObject({ message: "expected ';' after the expression, found end of snippet", range: { start: { offset: 5 } } });
  });

  it("recovers inside blocks and keeps the enclosing statement", () => {
    const { program, problems } = parse("if (a) { x = ; y = 1; }\nz = 2;");
    expect(problems).toHaveLength(1);
    expect(program.body).toMatchObject([
      { type: "If", consequent: { type: "Block", body: [{ type: "ExpressionStatement" }] } },
      { type: "ExpressionStatement" },
    ]);
  });

  it("skips a broken statement with a block as a whole", () => {
    const { program, problems } = parse("while (x +) { a = 1; b = 2; }\nc = 3;");
    expect(problems.map((p) => p.message)).toEqual(["expected an expression, found ')'"]);
    expect(program.body).toMatchObject([{ type: "ExpressionStatement" }]);
  });

  it("reports an unclosed block at the end", () => {
    expect(problemsOf("if (a) { x = 1;")).toEqual([{ message: "expected '}' to close the block", line: 1, column: 16 }]);
  });

  it("reports a stray closing brace and continues", () => {
    const { program, problems } = parse("x = 1; } y = 2;");
    expect(problems.map((p) => p.message)).toEqual(["unexpected '}'"]);
    expect(program.body).toHaveLength(2);
  });

  it("recovers inside struct bodies", () => {
    const { program, problems } = parse("struct s { float a = ; int b; }");
    expect(problems).toHaveLength(1);
    expect(program.body[0]).toMatchObject({ type: "StructDefinition", members: [{ declarators: [{ name: "b" }] }] });
  });

  it("includes lexer problems first", () => {
    expect(problemsOf("x = 1 $ 2;").map((p) => p.message)).toEqual([
      "unexpected character '$'",
      "expected ';' after the expression, found '2'",
    ]);
  });

  it("rejects unsupported keywords and qualifiers", () => {
    expect(problemsOf("illuminance (P) { }")[0]?.message).toBe("'illuminance' is not supported in snippets");
    expect(problemsOf("const float @m = 1;")[0]?.message).toBe("an attribute declaration cannot be 'const'");
  });

  it("requires 'while' after a do body", () => {
    expect(problemsOf("do { x++; } y = 1;")[0]?.message).toBe("expected 'while' after the 'do' body, found 'y'");
  });

  it("reports a function definition without a body", () => {
    expect(problemsOf("float f(float x);")[0]?.message).toBe("expected '{' to start the body of 'f', found ';'");
  });

  it("reports an expression where a type keyword stands alone", () => {
    expect(problemsOf("x = float;")[0]?.message).toBe("expected an expression, found keyword 'float'");
  });

  it("never loops on garbage", () => {
    const { problems } = parse(") ] } ( [ { , . ? : else");
    expect(problems.length).toBeGreaterThan(0);
  });
});

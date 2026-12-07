import { describe, expect, it } from "vitest";
import { check } from "./check.js";
import { parse } from "./parse.js";
import type { SnippetProblem } from "./problems.js";
import { errorsOf, problemsOf, typeOfLast } from "./snippet-test-helpers.js";
import { typeName } from "./types.js";

/** The source text a problem's range covers. */
function covered(source: string, problem: SnippetProblem): string {
  return source.slice(problem.range.start.offset, problem.range.end.offset);
}

function onlyError(source: string): { message: string; text: string; line: number; column: number } {
  const errors = problemsOf(source).filter((p) => p.severity === "error");
  expect(errors).toHaveLength(1);
  const error = errors[0] as SnippetProblem;
  return { message: error.message, text: covered(source, error), line: error.range.start.line, column: error.range.start.column };
}

function bindingsOf(source: string): { name: string; type: string; read: boolean; written: boolean }[] {
  const checked = check(parse(source).program);
  return checked.program.bindings.map((b) => ({ name: b.name, type: typeName(b.valueType), read: b.read, written: b.written }));
}

describe("problems carry the range of what is wrong", () => {
  it("undeclared variable", () => {
    expect(onlyError("float a = 1;\nfloat b = c + a;")).toEqual({
      message: "'c' is not declared",
      text: "c",
      line: 2,
      column: 11,
    });
  });

  it("type mismatch in an initializer", () => {
    expect(onlyError('float f = "text";')).toMatchObject({ message: "cannot assign string to float", text: '"text"' });
  });

  it("ambiguous call lists the candidates", () => {
    const error = onlyError("set(1, 2, 3, 4);");
    expect(error.message).toBe(
      "ambiguous call set(int, int, int, int); candidates: vector4 set(float, float, float, float); matrix2 set(float, float, float, float)",
    );
    expect(error.text).toBe("set(1, 2, 3, 4)");
  });

  it("no matching overload", () => {
    expect(onlyError('len(1);').message).toMatch(/^no version of len\(\) takes \(int\); candidates: int len\(string\)/);
  });

  it("unknown function", () => {
    expect(onlyError("float x = noise(1);")).toMatchObject({ message: "unknown function 'noise'", text: "noise" });
  });

  it("write to a read-only binding", () => {
    expect(onlyError("@ptnum = 3;")).toMatchObject({ message: "@ptnum is read-only", text: "@ptnum" });
    expect(onlyError("@Time += 1;")).toMatchObject({ message: "@Time is read-only" });
  });

  it("multi-component swizzle write", () => {
    expect(onlyError("vector v; v.xy = {1, 2};")).toMatchObject({
      message: "cannot assign to the swizzle '.xy' of several components; assign each component",
      text: "v.xy",
    });
  });

  it("break and continue outside a loop", () => {
    expect(onlyError("if (1) break;")).toMatchObject({ message: "'break' outside a loop", text: "break;" });
    expect(onlyError("continue;").message).toBe("'continue' outside a loop");
    expect(errorsOf("for (int i = 0; i < 3; i++) { if (i) break; continue; }")).toEqual([]);
    expect(errorsOf("int i = 0; do { i++; if (i > 2) break; } while (1);")).toEqual([]);
  });

  it("const and redeclaration", () => {
    expect(onlyError("const int k = 1; k = 2;").message).toBe("cannot assign to const 'k'");
    expect(onlyError("const float k;").message).toBe("const 'k' needs a value");
    expect(onlyError("int a; float a;")).toMatchObject({ message: "'a' is already declared in this scope", text: "a" });
  });

  it("matrix members are read-only", () => {
    expect(errorsOf("matrix3 m = 1; float f = m.xy;")).toEqual([]);
    expect(onlyError("matrix3 m = 1; m.xy = 2;").message).toBe(
      "matrix members such as '.xy' are read-only; index the matrix instead",
    );
  });

  it("bad swizzles and indexes", () => {
    expect(onlyError("vector v; float f = v.w;")).toMatchObject({ message: "'.w' is out of range for vector", text: "w" });
    expect(onlyError("vector2 v; float f = v.q;").message).toBe("'.q' is not a component of vector2");
    expect(onlyError("vector v; float f = v.u;").message).toBe("'.u' is not a component of vector");
    expect(onlyError("vector v; float f = v[3];")).toMatchObject({ message: "index 3 is out of range for vector (0 to 2)", text: "3" });
    expect(onlyError("float f; f[0] = 1;").message).toBe("cannot index float");
    expect(problemsOf("vector v; v[0.5] = 1;").map((p) => [p.severity, p.message])).toEqual([
      ["warning", "an index is a float; it is truncated to int"],
    ]);
  });

  it("a snippet return carries no value", () => {
    expect(onlyError("return 1;").message).toBe("a snippet cannot return a value; use 'return;' to stop this element");
  });

  it("not-yet-supported parts of the language are reported, not crashed on", () => {
    expect(errorsOf("int a[] = {1, 2};")).toEqual(["arrays are not supported yet"]);
    expect(errorsOf("float f(float x) { return x; }")).toEqual(["user functions are not supported yet"]);
    expect(errorsOf("struct s { float a; }")).toEqual(["structs are not supported yet"]);
    expect(errorsOf("i[]@pts;")).toEqual(["array attributes are not supported yet"]);
    expect(errorsOf("d@d;")).toEqual(["dict attributes are not supported yet"]);
  });

  it("errors do not cascade from an unknown name", () => {
    expect(errorsOf("vector v = q * 2 + {1, 2, 3};")).toEqual(["'q' is not declared"]);
  });
});

describe("warnings", () => {
  it("float to int truncates with a warning", () => {
    const problems = problemsOf("float f = 1.5; int i = f;");
    expect(problems.map((p) => [p.severity, p.message])).toEqual([["warning", "float value truncated to int"]]);
  });

  it("integer literals are 32-bit", () => {
    expect(errorsOf("int i = 4294967296;")).toEqual(["integer literal 4294967296 is out of range (ints are 32-bit)"]);
    expect(problemsOf("int i = 2147483648;").map((p) => p.severity)).toEqual(["warning"]);
    expect(problemsOf("int i = -2147483648;")).toEqual([]);
    expect(problemsOf("int i = 0xFFFFFFFF;")).toEqual([]);
  });
});

describe("scopes", () => {
  it("an inner block may shadow, and the outer name returns after it", () => {
    expect(errorsOf("int a = 1; { float a = 2; a += 0.5; } a += 1;")).toEqual([]);
    expect(typeOfLast("int a = 1; { vector a = 2; } a;")).toBe("int");
  });

  it("a block's names end with it", () => {
    expect(errorsOf("{ int inner = 1; } inner = 2;")).toEqual(["'inner' is not declared"]);
  });

  it("a for initializer's names are scoped to the loop", () => {
    expect(errorsOf("for (int i = 0; i < 2; i++) {} i = 1;")).toEqual(["'i' is not declared"]);
  });

  it("an initializer reads the outer name it shadows", () => {
    expect(errorsOf("int a = 1; { int a = a + 1; }")).toEqual([]);
  });
});

describe("bindings", () => {
  it("prefix wins", () => {
    expect(bindingsOf("f@P2 = 1; v@foo = 1; i@n = 1; s@label = ''; u@uvw = 1; p@q = 1; 3@m = 1; 4@m4 = 1; 2@m2 = 1;").map((b) => [b.name, b.type])).toEqual([
      ["P2", "float"],
      ["foo", "vector"],
      ["n", "int"],
      ["label", "string"],
      ["uvw", "vector2"],
      ["q", "vector4"],
      ["m", "matrix3"],
      ["m4", "matrix"],
      ["m2", "matrix2"],
    ]);
  });

  it("known names have their types, others are float", () => {
    expect(
      bindingsOf("@P; @Cd; @N; @uv; @uv3; @orient; @rot; @id; @pstate; @name; @instance; @mass;").map((b) => [b.name, b.type]),
    ).toEqual([
      ["P", "vector"],
      ["Cd", "vector"],
      ["N", "vector"],
      ["uv", "vector"],
      ["uv3", "vector"],
      ["orient", "vector4"],
      ["rot", "vector4"],
      ["id", "int"],
      ["pstate", "int"],
      ["name", "string"],
      ["instance", "string"],
      ["mass", "float"],
    ]);
  });

  it("records reads and writes", () => {
    expect(bindingsOf("v@Cd = @P; @P.y += 1; f@a = 1;")).toEqual([
      { name: "Cd", type: "vector", read: false, written: true },
      { name: "P", type: "vector", read: true, written: true },
      { name: "a", type: "float", read: false, written: true },
    ]);
  });

  it("the same name with two types is an error; one type twice is fine", () => {
    expect(onlyError("f@a = 1;\ni@a = 2;")).toMatchObject({
      message: "@a is bound as int here but as float before",
      text: "i@a",
      line: 2,
    });
    expect(errorsOf("v@Cd = 1; @Cd.x = 2;")).toEqual([]);
  });

  it("read-only element values are not bindings", () => {
    expect(bindingsOf("i@x = @ptnum + @numpt + @elemnum + @numelem; f@t = @Time + @Frame + @TimeInc;").map((b) => b.name)).toEqual(["x", "t"]);
    expect(typeOfLast("@ptnum;")).toBe("int");
    expect(typeOfLast("@Time;")).toBe("float");
    expect(errorsOf("f@ptnum;")).toEqual(["@ptnum is int, not float"]);
  });

  it("other inputs need a prefix, are read-only, and are numbered 0 to 3", () => {
    expect(bindingsOf("v@x = v@opinput1_P;")[1]).toMatchObject({ name: "opinput1_P", type: "vector" });
    expect(errorsOf("v@x = @opinput1_P;")).toEqual(["@opinput1_P needs a type prefix, e.g. f@opinput1_P or v@opinput1_P"]);
    expect(errorsOf("v@opinput1_P = 1;")).toEqual(["@opinput1_P reads another input and is read-only"]);
    expect(errorsOf("f@x = f@opinput4_a;")).toEqual(["@opinput4_a: inputs are numbered 0 to 3"]);
  });

  it("groups are int bindings", () => {
    expect(bindingsOf("i@group_top = 1; @group_side = @group_top;").map((b) => [b.name, b.type])).toEqual([
      ["group_top", "int"],
      ["group_side", "int"],
    ]);
    expect(errorsOf("f@group_top = 1;")).toEqual(["@group_top is a group membership, an int: write i@group_top or @group_top"]);
  });
});

// Values computed by generated code, checked by running snippets on one point and
// reading the attributes they write. Float results go through float32 columns, so
// the expected values are exactly representable or compared rounded.
import { describe, expect, it } from "vitest";
import { pointValue, printed, rounded } from "./snippet.test-helpers.js";

const int = (expression: string, setup = ""): unknown => pointValue(`${setup} i@out = ${expression};`, "out");
/** A float column row reads back as `[x]`. */
const float = (expression: string, setup = ""): unknown => {
  const value = rounded(pointValue(`${setup} f@out = ${expression};`, "out"));
  return Array.isArray(value) ? value[0] : value;
};
const vec = (expression: string, setup = ""): unknown => rounded(pointValue(`${setup} v@out = ${expression};`, "out"));
const vec4 = (expression: string, setup = ""): unknown => rounded(pointValue(`${setup} p@out = ${expression};`, "out"));
const str = (expression: string, setup = ""): unknown => pointValue(`${setup} s@out = ${expression};`, "out");

describe("int arithmetic", () => {
  it("division truncates toward zero", () => {
    expect(int("7 / 2")).toBe(3);
    expect(int("-7 / 2")).toBe(-3);
    expect(int("7 / -2")).toBe(-3);
  });

  // houdini-check: int division and remainder by zero give 0
  it("division and remainder by zero give 0", () => {
    expect(int("7 / 0")).toBe(0);
    expect(int("7 % 0")).toBe(0);
  });

  // houdini-check: int % takes the sign of the right operand, as vex/lang documents for %
  it("remainder takes the sign of the right operand", () => {
    expect(int("7 % 3")).toBe(1);
    expect(int("-7 % 3")).toBe(2);
    expect(int("7 % -3")).toBe(-2);
    expect(int("-6 % 3")).toBe(0);
  });

  it("wraps at 32 bits", () => {
    expect(int("2147483647 + 1")).toBe(-2147483648);
    expect(int("65536 * 65536")).toBe(0);
    expect(int("-2147483648 - 1")).toBe(2147483647);
    expect(int("0xFFFFFFFF")).toBe(-1);
  });

  it("bitwise operators", () => {
    expect(int("6 & 3")).toBe(2);
    expect(int("6 | 3")).toBe(7);
    expect(int("6 ^ 3")).toBe(5);
    expect(int("~0")).toBe(-1);
  });
});

describe("float arithmetic", () => {
  it("mixed int and float is float", () => {
    expect(float("7 / 2.0")).toBe(3.5);
    expect(float("1 + 0.5")).toBe(1.5);
  });

  // houdini-check: float % takes the sign of the right operand
  it("remainder takes the sign of the right operand", () => {
    expect(float("7.5 % 2")).toBe(1.5);
    expect(float("-7.5 % 2")).toBe(0.5);
    expect(float("7.5 % -2")).toBe(-0.5);
  });

  it("an int stored in a float attribute is converted", () => {
    expect(float("3")).toBe(3);
  });

  it("an int division assigned to a float is still an int division", () => {
    expect(float("1 / 2")).toBe(0);
  });
});

describe("vectors and matrices", () => {
  it("scalar with vector, both orders", () => {
    expect(vec("{1, 2, 3} * 2")).toEqual([2, 4, 6]);
    expect(vec("2 * {1, 2, 3}")).toEqual([2, 4, 6]);
    expect(vec("1 - {1, 2, 3}")).toEqual([0, -1, -2]);
    expect(vec("{2, 4, 8} / 2")).toEqual([1, 2, 4]);
    expect(vec("8 / {2, 4, 8}")).toEqual([4, 2, 1]);
  });

  it("vector with vector is component-wise", () => {
    expect(vec("{1, 2, 3} * {2, 3, 4}")).toEqual([2, 6, 12]);
    expect(vec("{1, 2, 3} + {1, 1, 1}")).toEqual([2, 3, 4]);
    expect(vec("{5, 5, 5} % {2, 3, 4}")).toEqual([1, 2, 1]);
    expect(vec("-{1, 2, 3}")).toEqual([-1, -2, -3]);
  });

  // houdini-check: the shorter vector is padded with {0,0,0,1} (ADR 0002)
  it("vectors of different sizes pad the shorter with {0,0,0,1}", () => {
    expect(vec4("{1, 2, 3} + {1, 1, 1, 1}")).toEqual([2, 3, 4, 2]);
    expect(vec4("{1, 2} * {1, 1, 1, 1}")).toEqual([1, 2, 0, 1]);
  });

  it("vector times matrix (row vector), with translation for 4×4", () => {
    const setup = "matrix3 m = {0, 1, 0,  -1, 0, 0,  0, 0, 1};";
    expect(vec("{1, 0, 0} * m", setup)).toEqual([0, 1, 0]);
    const translate = "matrix t = {1,0,0,0, 0,1,0,0, 0,0,1,0, 10,20,30,1};";
    expect(vec("{1, 2, 3} * t", translate)).toEqual([11, 22, 33]);
    expect(vec4("{1, 2, 3, 1} * t", translate)).toEqual([11, 22, 33, 1]);
    expect(vec4("{1, 2, 3, 0} * t", translate)).toEqual([1, 2, 3, 0]);
  });

  it("matrix times matrix", () => {
    const setup = "matrix2 a = {1, 2, 3, 4}; matrix2 b = {0, 1, 1, 0}; matrix2 c = a * b;";
    expect(rounded(pointValue(`${setup} 2@out = c;`, "out"))).toEqual([2, 1, 4, 3]);
    expect(rounded(pointValue(`${setup} 2@out = a * 2 - 1;`, "out"))).toEqual([1, 3, 5, 7]);
  });

  it("equality of vectors", () => {
    expect(int("{1, 2, 3} == {1, 2, 3}")).toBe(1);
    expect(int("{1, 2, 3} != {1, 2, 4}")).toBe(1);
  });
});

describe("comparisons, logic, strings", () => {
  it("comparisons give 1 or 0", () => {
    expect(int("1 < 2")).toBe(1);
    expect(int("2.5 <= 2")).toBe(0);
    expect(int("3 == 3.0")).toBe(1);
    expect(int('"abc" < "abd"')).toBe(1);
  });

  it("logical operators short-circuit and give 1 or 0", () => {
    expect(int("2 && 3")).toBe(1);
    expect(int("0 || 0.5")).toBe(1);
    expect(int("!5")).toBe(0);
    expect(int('"" || 0')).toBe(0);
    expect(int("x", "int x = 0; int y = 0 && (x = 5);")).toBe(0);
    expect(int("x", "int x = 0; int y = 1 || (x = 5);")).toBe(0);
  });

  // houdini-check: `~=` takes the pattern on the right
  it("~= matches a glob", () => {
    expect(int('"piece12" ~= "piece*"')).toBe(1);
    expect(int('"piece12" ~= "p?ece1[0-9]"')).toBe(1);
    expect(int('"box" ~= "piece*"')).toBe(0);
  });

  // houdini-check: VEX concatenates strings with +
  it("string + string concatenates", () => {
    expect(str('"pt" + "_" + "a"')).toBe("pt_a");
  });

  it("the conditional operator", () => {
    expect(int("1 ? 2 : 3")).toBe(2);
    expect(float("0 ? 2 : 3.5")).toBe(3.5);
  });
});

describe("casts and constructors", () => {
  it("int(), float(), string()", () => {
    expect(int("int(2.9)")).toBe(2);
    expect(int("int(-2.9)")).toBe(-2);
    expect(int("(int)3.7")).toBe(3);
    expect(int('int("42abc")')).toBe(42);
    expect(float('float("1.5")')).toBe(1.5);
    expect(float("(float)1 / 2")).toBe(0.5);
    expect(str("string(42)")).toBe("42");
    expect(str("string(1.5)")).toBe("1.5");
    expect(str("string({1, 2.5, 3})")).toBe("{1,2.5,3}");
  });

  it("vector constructors from components, scalars and other sizes", () => {
    expect(vec("vector(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(vec("vector(2)")).toEqual([2, 2, 2]);
    expect(vec("(vector)2")).toEqual([2, 2, 2]);
    expect(vec("vector(vector2(1, 2))")).toEqual([1, 2, 0]);
    expect(vec("vector(vector4(1, 2, 3, 4))")).toEqual([1, 2, 3]);
    expect(vec4("vector4({1, 2, 3})")).toEqual([1, 2, 3, 1]);
    expect(rounded(pointValue("u@out = vector2({4, 5, 6});", "out"))).toEqual([4, 5]);
  });

  // houdini-check: matrix3(1) is the identity; size changes pad with the identity
  it("matrix constructors", () => {
    expect(pointValue("3@out = matrix3(1);", "out")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(pointValue("2@out = matrix2(1, 2, 3, 4);", "out")).toEqual([1, 2, 3, 4]);
    expect(pointValue("2@out = matrix2(matrix3(2));", "out")).toEqual([2, 0, 0, 2]);
    expect(pointValue("3@out = matrix3(matrix2(1, 2, 3, 4));", "out")).toEqual([1, 2, 0, 3, 4, 0, 0, 0, 1]);
  });

  it("set() builds what the context expects", () => {
    expect(vec("set(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(vec4("set(1, 2, 3, 4)")).toEqual([1, 2, 3, 4]);
    expect(pointValue("2@out = set(1, 2, 3, 4);", "out")).toEqual([1, 2, 3, 4]);
  });

  it("assignment converts: scalar broadcast, vector resize, float truncation", () => {
    expect(vec("1")).toEqual([1, 1, 1]);
    expect(vec("x", "vector x = 1;")).toEqual([1, 1, 1]);
    expect(vec4("x", "vector x = {1, 2, 3};")).toEqual([1, 2, 3, 1]);
    expect(int("x", "int x = 2.9;")).toBe(2);
  });

  it("len() of strings counts UTF-8 bytes, of vectors components", () => {
    expect(int('len("abc")')).toBe(3);
    expect(int('len("é")')).toBe(2);
    expect(int("len({1, 2, 3})")).toBe(3);
  });
});

describe("swizzles and indexing", () => {
  it("read with xyzw, rgba and uv letters", () => {
    expect(float("v.y", "vector v = {1, 2, 3};")).toBe(2);
    expect(vec("v.zyx", "vector v = {1, 2, 3};")).toEqual([3, 2, 1]);
    expect(vec("v.rrb", "vector v = {1, 2, 3};")).toEqual([1, 1, 3]);
    expect(vec4("v.xxyy", "vector2 v = {1, 2};")).toEqual([1, 1, 2, 2]);
    expect(float("v.v", "vector2 v = {1, 2};")).toBe(2);
    expect(vec("({1, 2, 3} * 2).zyx")).toEqual([6, 4, 2]);
  });

  it("matrix members and rows", () => {
    const setup = "matrix3 m = {1, 2, 3, 4, 5, 6, 7, 8, 9};";
    expect(float("m.yz", setup)).toBe(6);
    expect(vec("m[2]", setup)).toEqual([7, 8, 9]);
    expect(float("m[1][0]", setup)).toBe(4);
  });

  it("single-component writes, plain and compound", () => {
    expect(vec("v", "vector v = 0; v.y = 5; v[2] += 2; v.x -= 1;")).toEqual([-1, 5, 2]);
    expect(vec("v", "vector v = 0; int i = 1; v[i] = 7;")).toEqual([0, 7, 0]);
  });

  it("matrix element and row writes", () => {
    expect(pointValue("matrix2 m = 0; m[1][0] = 3; m[0] = {1, 2}; 2@out = m;", "out")).toEqual([1, 2, 3, 0]);
  });

  it("vectors have value semantics: a component write does not change a copy", () => {
    expect(vec("a", "vector a = {1, 2, 3}; vector b = a; b.x = 9;")).toEqual([1, 2, 3]);
  });

  it("a computed index is clamped, and evaluated once in compound writes", () => {
    expect(float("v[i]", "vector v = {1, 2, 3}; int i = 7;")).toBe(3);
    expect(float("v[i]", "vector v = {1, 2, 3}; int i = -1;")).toBe(1);
    expect(vec("v", "vector v = 0; int i = 0; v[i++] += 1; v[i] += 10;")).toEqual([1, 10, 0]);
  });
});

describe("assignments and updates as expressions", () => {
  it("assignment gives the assigned value; chains work", () => {
    expect(int("a + b", "int a; int b; a = b = 3;")).toBe(6);
    expect(float("v.y", "vector v; float f = v.y = 2.5;")).toBe(2.5);
  });

  it("prefix and postfix ++/--", () => {
    expect(int("a * 10 + b", "int a = 1; int b = a++;")).toBe(21);
    expect(int("a * 10 + b", "int a = 1; int b = ++a;")).toBe(22);
    expect(float("v.x", "vector v = 1; v.x++; ++v.x;")).toBe(3);
    expect(float("f", "float f = 0.5; f--;")).toBe(-0.5);
  });

  it("all compound operators", () => {
    expect(int("a", "int a = 10; a += 5; a -= 3; a *= 4; a /= 5; a %= 7;")).toBe(2);
    expect(int("a", "int a = 12; a &= 10; a |= 1; a ^= 3;")).toBe(10);
    expect(vec("v", "vector v = 1; v *= 3; v /= {1, 3, 1};")).toEqual([3, 1, 3]);
  });
});

describe("control flow", () => {
  it("if / else", () => {
    expect(int("r", "int r; if (2 > 1) r = 1; else r = 2;")).toBe(1);
    expect(int("r", "int r; if (0.0) { r = 1; } else if (\"x\") { r = 2; } else { r = 3; }")).toBe(2);
  });

  it("for with break and continue (continue runs the step)", () => {
    expect(int("s", "int s = 0; for (int i = 0; i < 10; i++) { if (i == 5) break; if (i % 2) continue; s += i; }")).toBe(6);
  });

  it("while and do-while", () => {
    expect(int("n", "int n = 0; while (n < 7) n += 3;")).toBe(9);
    expect(int("n", "int n = 10; do { n++; } while (n < 5);")).toBe(11);
  });

  it("return ends the element but keeps what it wrote", () => {
    expect(pointValue("i@a = 1; if (1) return; i@a = 2;", "a")).toBe(1);
    expect(pointValue("i@a = 0; for (int i = 0; i < 10; i++) { i@a = i; if (i == 3) return; }", "a")).toBe(3);
  });

  it("an inner scope shadows and the outer variable is unchanged", () => {
    expect(int("a", "int a = 1; { int a = a + 10; a += 1; }")).toBe(1);
    expect(int("b", "int a = 1; int b; { int a = a + 10; b = a; }")).toBe(11);
  });

  it("locals start fresh for every element", () => {
    expect(pointValue("int n; n += 1; i@out = n;", "out", 0)).toBe(1);
  });
});

describe("printf", () => {
  it("formats C conversions and vectors", () => {
    expect(printed('printf("%d %i %5.2f|%-4s|%g\\n", 42, 7, 3.14159, "ab", 0.5);')).toEqual(["42 7  3.14|ab  |0.5"]);
    expect(printed('printf("%g\\n", {1, 2.5, 3});')).toEqual(["{1,2.5,3}"]);
    expect(printed('printf("100%%\\n");')).toEqual(["100%"]);
    expect(printed('printf("a"); printf("b\\nc\\n");')).toEqual(["ab", "c"]);
  });
});

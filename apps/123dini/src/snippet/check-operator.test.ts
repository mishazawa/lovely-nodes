import { describe, expect, it } from "vitest";
import { errorsOf, typeOfLast } from "./snippet.test-helpers.js";

const DECLS = [
  "int i; float f; string s;",
  "vector2 v2; vector v; vector4 v4;",
  "matrix2 m2; matrix3 m3; matrix m4;",
].join(" ");

const typeOf = (expression: string): string => typeOfLast(`${DECLS} ${expression};`);
const errorOf = (expression: string): string[] => errorsOf(`${DECLS} ${expression};`);

describe("operator typing: arithmetic", () => {
  it("int with int stays int, any float makes float", () => {
    expect(typeOf("i + i")).toBe("int");
    expect(typeOf("i / i")).toBe("int");
    expect(typeOf("i % i")).toBe("int");
    expect(typeOf("i + f")).toBe("float");
    expect(typeOf("f * i")).toBe("float");
    expect(typeOf("1 / 2")).toBe("int");
    expect(typeOf("1.0 / 2")).toBe("float");
  });

  it("scalar with vector gives the vector, both orders", () => {
    expect(typeOf("v * f")).toBe("vector");
    expect(typeOf("2 * v")).toBe("vector");
    expect(typeOf("1 - v4")).toBe("vector4");
    expect(typeOf("v2 / i")).toBe("vector2");
    expect(typeOf("v % 2")).toBe("vector");
  });

  // houdini-check: different sizes give the larger, the shorter padded {0,0,0,1} (ADR 0002)
  it("vectors of different sizes give the larger", () => {
    expect(typeOf("v + v")).toBe("vector");
    expect(typeOf("v * v")).toBe("vector");
    expect(typeOf("v2 + v")).toBe("vector");
    expect(typeOf("v + v4")).toBe("vector4");
  });

  it("matrices: component-wise with scalars and same-size matrices, product with *", () => {
    expect(typeOf("m3 * m3")).toBe("matrix3");
    expect(typeOf("m4 + m4")).toBe("matrix");
    expect(typeOf("m3 * 2")).toBe("matrix3");
    expect(typeOf("2 * m2")).toBe("matrix2");
    expect(typeOf("m4 / f")).toBe("matrix");
  });

  it("vector times matrix: same size, and vector times 4×4 as a point transform", () => {
    expect(typeOf("v * m3")).toBe("vector");
    expect(typeOf("v * m4")).toBe("vector");
    expect(typeOf("v4 * m4")).toBe("vector4");
    expect(typeOf("v2 * m2")).toBe("vector2");
  });

  it("string + string concatenates", () => {
    expect(typeOf('s + "x"')).toBe("string");
  });

  it("rejects what VEX rejects", () => {
    expect(errorOf("s + 1")).toEqual(["cannot add string and int: convert the number with string() first"]);
    expect(errorOf("s - s")).toEqual(["cannot apply '-' to string and string"]);
    expect(errorOf("m3 * m4")).toEqual(["cannot apply '*' to matrices of different sizes (matrix3, matrix)"]);
    expect(errorOf("m3 * v")).toEqual(["cannot multiply matrix3 by vector: write the vector first (v * m)"]);
    expect(errorOf("v2 * m3")).toEqual(["cannot apply '*' to vector2 and matrix3"]);
    expect(errorOf("m3 % 2")).toEqual(["cannot apply '%' to matrix3 and int"]);
    expect(errorOf("m3 / m3")).toEqual(["cannot apply '/' to matrix3 and matrix3"]);
    expect(errorOf("v + m3")).toEqual(["cannot apply '+' to vector and matrix3"]);
  });
});

describe("operator typing: comparisons, logic, bits", () => {
  it("comparisons give int", () => {
    expect(typeOf("i < f")).toBe("int");
    expect(typeOf("s < s")).toBe("int");
    expect(typeOf("s == s")).toBe("int");
    expect(typeOf("v == v")).toBe("int");
    expect(typeOf("m3 != m3")).toBe("int");
    expect(typeOf('s ~= "a*"')).toBe("int");
  });

  it("rejects comparisons across kinds", () => {
    expect(errorOf("v < v")).toEqual(["cannot apply '<' to vector and vector"]);
    expect(errorOf("v == v4")).toEqual(["cannot apply '==' to vector and vector4"]);
    expect(errorOf("s == 1")).toEqual(["cannot apply '==' to string and int"]);
    expect(errorOf("i ~= s")).toEqual(["cannot apply '~=' to int and string"]);
  });

  it("logical operators take conditions and give int", () => {
    expect(typeOf("i && f")).toBe("int");
    expect(typeOf("s || i")).toBe("int");
    expect(typeOf("!f")).toBe("int");
    expect(errorOf("v && i")).toEqual(["a condition must be int, float or string, not vector"]);
  });

  it("bitwise operators are int only", () => {
    expect(typeOf("i & 3")).toBe("int");
    expect(typeOf("~i")).toBe("int");
    expect(errorOf("f | 1")).toEqual(["cannot apply '|' to float and int"]);
    expect(errorOf("~f")).toEqual(["cannot apply '~' to float"]);
  });

  it("unary minus keeps the type", () => {
    expect(typeOf("-i")).toBe("int");
    expect(typeOf("-v")).toBe("vector");
    expect(typeOf("-m3")).toBe("matrix3");
    expect(errorOf("-s")).toEqual(["cannot apply '-' to string"]);
  });
});

describe("conditional expression", () => {
  it("unifies its branches", () => {
    expect(typeOf("i ? i : i")).toBe("int");
    expect(typeOf("i ? i : f")).toBe("float");
    expect(typeOf("i ? v : 1")).toBe("vector");
    expect(typeOf("i ? v2 : v")).toBe("vector");
    expect(errorOf("i ? s : 1")).toEqual(["the branches of '?:' have different types (string and int)"]);
  });
});

describe("assignments", () => {
  it("give the target's type, compound ones too", () => {
    expect(typeOf("f = i")).toBe("float");
    expect(typeOf("v = 1")).toBe("vector");
    expect(typeOf("v *= m3")).toBe("vector");
    expect(typeOf("v4 += 1")).toBe("vector4");
    expect(typeOf("i += 1")).toBe("int");
    expect(typeOf("i++")).toBe("int");
    expect(typeOf("--f")).toBe("float");
    expect(typeOf("s += s")).toBe("string");
  });

  it("rejects what cannot be assigned", () => {
    expect(errorOf("f = v")).toEqual(["cannot assign vector to float"]);
    expect(errorOf("f *= v")).toEqual(["cannot assign vector to float"]);
    expect(errorOf("s = 1")).toEqual(["cannot assign int to string"]);
    expect(errorOf("v = m3")).toEqual(["cannot assign matrix3 to vector"]);
    expect(errorOf("v++")).toEqual(["cannot apply '++' to vector"]);
  });
});

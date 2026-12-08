import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { normalize, refract } from "./runtime-vector-math.js";
import { errorsOf, pointValue, printed, rounded, typeOfLast } from "./snippet.test-helpers.js";

/** The value `expression` gives as float attribute `x`, rounded. */
function float(expression: string): number {
  const value = rounded(pointValue(`f@x = ${expression};`, "x"));
  return (Array.isArray(value) ? value[0] : value) as number;
}

/** The value `expression` gives as vector attribute `v`, rounded. */
function vector(expression: string): readonly number[] {
  return rounded(pointValue(`v@v = ${expression};`, "v")) as readonly number[];
}

describe("length, distance", () => {
  it.each([
    ["length({3, 4, 0})", 5],
    ["length(set(3, 4))", 5],
    ["length({1, 1, 1, 1})", 2],
    ["length(-2.5)", 2.5],
    ["length2({3, 4, 0})", 25],
    ["length2(set(1, 2))", 5],
    ["length2({1, 1, 1, 1})", 4],
    ["length2(-3)", 9],
    ["distance({1, 1, 1}, {4, 5, 1})", 5],
    ["distance(set(0, 0), set(3, 4))", 5],
    ["distance2({1, 1, 1}, {4, 5, 1})", 25],
    ["distance2({0, 0, 0, 0}, {1, 1, 1, 1})", 4],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });
});

describe("normalize", () => {
  it("scales to length 1", () => {
    expect(vector("normalize({3, 0, 4})")).toEqual([0.6, 0, 0.8]);
    expect(rounded(pointValue("u@u = normalize(set(0, -2));", "u"))).toEqual([0, -1]);
    expect(rounded(pointValue("p@q = normalize({1, 1, 1, 1});", "q"))).toEqual([0.5, 0.5, 0.5, 0.5]);
  });

  it("leaves a zero vector zero", () => {
    expect(vector("normalize({0, 0, 0})")).toEqual([0, 0, 0]);
    expect(normalize([0, 0])).toEqual([0, 0]);
  });
});

describe("dot, cross", () => {
  it("dot of every size", () => {
    expect(float("dot({1, 2, 3}, {4, 5, 6})")).toBe(32);
    expect(float("dot(set(1, 2), set(3, 4))")).toBe(11);
    expect(float("dot({1, 2, 3, 4}, {1, 1, 1, 1})")).toBe(10);
  });

  it("cross of 3-vectors", () => {
    expect(vector("cross({1, 0, 0}, {0, 1, 0})")).toEqual([0, 0, 1]);
    expect(vector("cross({0, 1, 0}, {1, 0, 0})")).toEqual([0, 0, -1]);
    expect(vector("cross({1, 2, 3}, {4, 5, 6})")).toEqual([-3, 6, -3]);
  });
});

describe("getcomp", () => {
  it("reads a component of a vector or an element of a matrix", () => {
    expect(float("getcomp({1, 2, 3}, 1)")).toBe(2);
    expect(float("getcomp(set(5, 6), 1)")).toBe(6);
    expect(float("getcomp({1, 2, 3, 4}, 3)")).toBe(4);
    expect(float("getcomp(matrix3(set(1, 2, 3, 4, 5, 6, 7, 8, 9)), 1, 2)")).toBe(6);
    expect(float("getcomp(matrix2(set(1, 2, 3, 4)), 1, 0)")).toBe(3);
    expect(float("getcomp(matrix(1), 3, 3)")).toBe(1);
  });

  it("clamps an index out of range, as v[i] does", () => {
    // houdini-check
    expect([float("getcomp({1, 2, 3}, 7)"), float("getcomp({1, 2, 3}, -1)")]).toEqual([3, 1]);
    expect(float("getcomp(matrix2(set(1, 2, 3, 4)), 5, 5)")).toBe(4);
  });
});

describe("setcomp", () => {
  /** What `printf("%g", expression)` prints after `setup`. */
  function shown(setup: string, expression: string): string {
    return printed(`${setup} printf("%g", ${expression});`)[0] ?? "";
  }

  it("sets a component of the vector it is given, of every size", () => {
    expect(shown("vector v = {1, 2, 3}; setcomp(v, 9, 1);", "v")).toBe("{1,9,3}");
    expect(shown("vector2 u = set(1, 2); setcomp(u, 7, 0);", "u")).toBe("{7,2}");
    expect(shown("vector4 q = {1, 2, 3, 4}; setcomp(q, 0, 3);", "q")).toBe("{1,2,3,0}");
  });

  it("sets an element of the matrix it is given, of every size", () => {
    // Matrices print row by row, flat.
    expect(shown("matrix2 m = 1; setcomp(m, 5, 0, 1);", "m")).toBe("{1,5,0,1}");
    expect(shown("matrix3 m = 1; setcomp(m, 5, 2, 0);", "m")).toBe("{1,0,0,0,1,0,5,0,1}");
    expect(shown("matrix m = 1; setcomp(m, 5, 1, 3);", "m")).toBe("{1,0,0,0,0,1,0,5,0,0,1,0,0,0,0,1}");
  });

  it("takes an int value as a float, and an attribute binding as the place", () => {
    expect(pointValue("setcomp(v@P, 4, 2);", "P")).toEqual([0, 0, 4]);
  });

  it("writes through a matrix row, an array element and a struct member", () => {
    expect(shown("matrix3 m = 1; setcomp(m[1], 5, 0);", "m")).toBe("{1,0,0,5,1,0,0,0,1}");
    expect(shown("vector a[] = {{1, 1, 1}, {2, 2, 2}}; int i = 0; setcomp(a[i++], 0, 1);", "a")).toBe("{{1,0,1},{2,2,2}}");
    expect(shown("struct S { vector v; } S s = S({1, 2, 3}); setcomp(s.v, 0, 0);", "s.v")).toBe("{0,2,3}");
  });

  it("clamps an index out of range, as getcomp does", () => {
    // houdini-check
    expect(shown("vector v = {1, 2, 3}; setcomp(v, 9, 7); setcomp(v, 8, -1);", "v")).toBe("{8,2,9}");
    expect(shown("matrix2 m = 1; setcomp(m, 5, 9, -3);", "m")).toBe("{1,0,5,1}");
  });

  it("leaves other variables holding the same vector unchanged", () => {
    expect(shown("vector a = {1, 2, 3}; vector b = a; setcomp(b, 0, 0);", "a")).toBe("{1,2,3}");
  });

  it("refuses an argument that is not a writable vector of that size", () => {
    expect(errorsOf("setcomp({1, 2, 3}, 0, 0);")[0]).toBe(
      "setcomp() changes its argument 1: it must be a variable, attribute, element or member of type vector",
    );
    expect(errorsOf("const vector v = {1, 2, 3}; setcomp(v, 0, 0);")).not.toEqual([]);
    expect(errorsOf("vector4 q = 0; setcomp(q, 0, 0, 0);")[0]).toMatch(/^no version of setcomp\(\)/);
  });

  it("is not in parm expressions", () => {
    expect(evaluateExpression("setcomp({1, 2, 3}, 0, 0)").ok).toBe(false);
  });
});

describe("min, max, avg, sum of a vector's components", () => {
  it.each([
    ["min({3, -1, 2})", -1],
    ["max({3, -1, 2})", 3],
    ["avg({3, -1, 4})", 2],
    ["sum({3, -1, 4})", 6],
    ["min(set(4, 2))", 2],
    ["max({1, 2, 3, 4})", 4],
    ["avg(set(1, 2))", 1.5],
    ["sum({1, 2, 3, 4})", 10],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("give a float", () => {
    expect(typeOfLast("min({1, 2, 3});")).toBe("float");
    expect(typeOfLast("min({1, 2, 3}, {0, 0, 0});")).toBe("vector");
  });
});

describe("reflect, refract", () => {
  it("reflects about a normal", () => {
    expect(vector("reflect({1, -1, 0}, {0, 1, 0})")).toEqual([1, 1, 0]);
  });

  it("refracts by Snell's law", () => {
    // houdini-check: the inputs are taken as given (normalized by the caller).
    expect(vector("refract({0, -1, 0}, {0, 1, 0}, 0.5)")).toEqual([0, -1, 0]);
    const out = refract([Math.SQRT1_2, -Math.SQRT1_2, 0], [0, 1, 0], 1 / 1.5);
    expect(out[0]).toBeCloseTo(Math.SQRT1_2 / 1.5);
    expect(Math.hypot(...out)).toBeCloseTo(1);
  });

  it("gives the zero vector on total internal reflection", () => {
    // houdini-check
    expect(vector("refract(normalize({1, -0.1, 0}), {0, 1, 0}, 1.5)")).toEqual([0, 0, 0]);
  });
});

describe("vector functions", () => {
  it("leave their arguments unchanged", () => {
    const source = "vector a = {3, 0, 4}; v@n = normalize(a); v@r = reflect(a, {0, 1, 0}); f@l = length(a); v@a = a;";
    expect(pointValue(source, "a")).toEqual([3, 0, 4]);
  });

  it("refuse vectors of different sizes", () => {
    expect(errorsOf("f@x = dot({1, 2, 3}, set(1, 2));")[0]).toMatch(/^no version of dot\(\)/);
  });

  it("work in a parm expression", () => {
    expect(evaluateExpression("length({3, 4, 0}) + dot({1, 0, 0}, {2, 0, 0})")).toEqual({
      ok: true,
      value: { type: "float", value: 7 },
      problems: [],
    });
  });
});

import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { errorsOf, pointValue, rounded, typeOfLast } from "./snippet.test-helpers.js";

describe("fit", () => {
  it.each([
    ["fit(5, 0, 10, 0, 1)", 0.5],
    ["fit(0.25, 0, 1, 10, 20)", 12.5],
    ["fit(0.25, 0, 1, 20, 10)", 17.5],
    ["fit(3, 4, 2, 0, 1)", 0.5],
    ["fit(-1, 0, 1, 10, 20)", 10],
    ["fit(2, 0, 1, 10, 20)", 20],
    ["fit(5, 4, 2, 0, 1)", 0],
  ])("%s", (expression, expected) => {
    expect(rounded(pointValue(`f@x = ${expression};`, "x"))).toEqual([expected]);
  });

  it("an old range of zero width gives the middle of the new one", () => {
    // houdini-check
    expect(pointValue("f@x = fit(1, 3, 3, 10, 20);", "x")).toEqual([15]);
  });

  it("fits vectors component by component", () => {
    expect(pointValue("v@v = fit({0.5, 2, -1}, {0, 0, 0}, {1, 1, 1}, {0, 10, 100}, {10, 20, 200});", "v")).toEqual([5, 20, 100]);
    expect(pointValue("u@v = fit(set(1, 2), set(0, 0), set(2, 4), set(0, 0), set(1, 1));", "v")).toEqual([0.5, 0.5]);
  });

  it("does not mix vectors and floats", () => {
    expect(errorsOf("v@v = fit(@P, 0, 1, 0, 2);")[0]).toMatch(/^no version of fit\(\) takes \(vector, int, int, int, int\)/);
  });

  it("works in a parm expression", () => {
    expect(evaluateExpression("fit(5, 0, 10, 0, 1)")).toEqual({ ok: true, value: { type: "float", value: 0.5 }, problems: [] });
  });
});

/** The value `expression` gives as float attribute `x`, rounded. */
function float(expression: string): number {
  const value = rounded(pointValue(`f@x = ${expression};`, "x"));
  return (Array.isArray(value) ? value[0] : value) as number;
}

/** The value `expression` gives as int attribute `x`. */
function int(expression: string): number {
  const value = pointValue(`i@x = ${expression};`, "x");
  return (Array.isArray(value) ? value[0] : value) as number;
}

/** The value `expression` gives as vector attribute `v`, rounded. */
function vector(expression: string): readonly number[] {
  return rounded(pointValue(`v@v = ${expression};`, "v")) as readonly number[];
}

describe("fit01, fit10, fit11, efit", () => {
  it.each([
    ["fit01(0.25, 10, 20)", 12.5],
    ["fit01(2, 10, 20)", 20],
    ["fit10(0.25, 10, 20)", 17.5],
    ["fit10(-1, 10, 20)", 20],
    ["fit11(0, 10, 20)", 15],
    ["fit11(-3, 10, 20)", 10],
    ["efit(15, 0, 10, 0, 1)", 1.5],
    ["efit(-5, 0, 10, 0, 1)", -0.5],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("efit with an old range of zero width gives the middle of the new one", () => {
    // houdini-check
    expect(float("efit(7, 2, 2, 0, 10)")).toBe(5);
  });

  it("works on vectors component by component", () => {
    expect(vector("fit01({0, 0.5, 2}, {0, 0, 0}, {10, 10, 10})")).toEqual([0, 5, 10]);
    expect(vector("fit11({-1, 0, 1}, {0, 0, 0}, {2, 2, 2})")).toEqual([0, 1, 2]);
    expect(vector("fit10({1, 0, 0.5}, {0, 0, 0}, {2, 2, 2})")).toEqual([0, 2, 1]);
    expect(vector("efit({2, 0, 0}, {0, 0, 0}, {1, 1, 1}, {0, 0, 0}, {1, 2, 3})")).toEqual([2, 0, 0]);
  });
});

describe("clamp, min, max, abs, sign", () => {
  it.each([
    ["clamp(5, 0, 1)", 1],
    ["clamp(-5, 0, 1)", 0],
    ["clamp(0.5, 0, 1)", 0.5],
    ["min(3, 1.5)", 1.5],
    ["max(3, 1.5)", 3],
    ["min(4, 2, 8, -1, 3)", -1],
    ["max(1, 2, 3, 4, 5, 6, 7, 8)", 8],
    ["abs(-2.5)", 2.5],
    ["sign(-0.5)", -1],
    ["sign(0.0)", 0],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("keeps ints int", () => {
    expect(typeOfLast("clamp(5, 0, 3);")).toBe("int");
    expect(typeOfLast("min(5, 0, 3);")).toBe("int");
    expect(typeOfLast("max(5, 7);")).toBe("int");
    expect(typeOfLast("abs(-5);")).toBe("int");
    expect(typeOfLast("sign(-5);")).toBe("int");
    expect(typeOfLast("min(5, 0.5);")).toBe("float");
    expect(int("abs(-7)")).toBe(7);
    expect(int("clamp(9, 0, 3)")).toBe(3);
  });

  it("clamp with lo above hi gives lo", () => {
    // houdini-check
    expect(float("clamp(0.5, 1, 0)")).toBe(1);
  });

  it("works on vectors", () => {
    expect(vector("clamp({-1, 0.5, 3}, 0, 1)")).toEqual([0, 0.5, 1]);
    expect(vector("clamp({-1, 0.5, 3}, {0, 0, 0}, {1, 0.25, 2})")).toEqual([0, 0.25, 2]);
    expect(vector("min({1, 5, 3}, {4, 2, 6}, {0, 9, 9})")).toEqual([0, 2, 3]);
    expect(vector("max({1, 5, 3}, {4, 2, 6})")).toEqual([4, 5, 6]);
    expect(vector("abs({-1, 2, -3})")).toEqual([1, 2, 3]);
    expect(vector("sign({-4, 0, 3})")).toEqual([-1, 0, 1]);
    expect(rounded(pointValue("u@u = min(set(1, 5), set(3, 2));", "u"))).toEqual([1, 2]);
    expect(rounded(pointValue("p@q = max({1, 5, 0, 0}, {3, 2, 0, 1});", "q"))).toEqual([3, 5, 0, 1]);
  });

  it("refuses more than eight arguments to min", () => {
    expect(errorsOf("f@x = min(1, 2, 3, 4, 5, 6, 7, 8, 9);")[0]).toMatch(/^no version of min\(\)/);
  });
});

describe("lerp, smooth, select", () => {
  it.each([
    ["lerp(10, 20, 0.25)", 12.5],
    ["lerp(10, 20, 1.5)", 25],
    ["smooth(0, 1, -1)", 0],
    ["smooth(0, 1, 2)", 1],
    ["smooth(0, 1, 0.5)", 0.5],
    ["smooth(0, 2, 0.5)", 0.15625],
    ["select(1, 2.5, 7)", 2.5],
    ["select(0, 2.5, 7)", 7],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("smooth raises the curve to the rolloff", () => {
    // houdini-check: Houdini's exact rolloff shape.
    expect(float("smooth(0, 1, 0.5, 2)")).toBe(0.25);
    expect(float("smooth(0, 1, 0.5, 1)")).toBe(0.5);
  });

  it("smooth with a range of zero width is a step", () => {
    // houdini-check
    expect([float("smooth(1, 1, 0.5)"), float("smooth(1, 1, 1)")]).toEqual([0, 1]);
  });

  it("lerps vectors by a float or by a vector", () => {
    expect(vector("lerp({0, 0, 0}, {2, 4, 8}, 0.5)")).toEqual([1, 2, 4]);
    expect(vector("lerp({0, 0, 0}, {2, 4, 8}, {0, 0.5, 1})")).toEqual([0, 2, 8]);
  });

  it("selects any type", () => {
    expect(vector("select(0, {1, 2, 3}, {4, 5, 6})")).toEqual([4, 5, 6]);
    expect(int("select(1, 3, 4)")).toBe(3);
    expect(pointValue('s@s = select(1, "a", "b");', "s")).toBe("a");
  });
});

describe("rounding", () => {
  it.each([
    ["floor(-1.5)", -2],
    ["ceil(-1.5)", -1],
    ["trunc(-1.5)", -1],
    ["trunc(1.5)", 1],
    ["frac(1.25)", 0.25],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("round takes halves away from zero, rint to the even one", () => {
    // houdini-check
    expect([float("round(2.5)"), float("round(-2.5)"), float("round(1.4)")]).toEqual([3, -3, 1]);
    expect([float("rint(2.5)"), float("rint(3.5)"), float("rint(-2.5)"), float("rint(-1.5)"), float("rint(1.6)")]).toEqual([
      2, 4, -2, -2, 2,
    ]);
  });

  it("frac of a negative number is above the floor", () => {
    // houdini-check
    expect(float("frac(-0.25)")).toBe(0.75);
  });

  it("works on vectors", () => {
    expect(vector("floor({1.5, -1.5, 2})")).toEqual([1, -2, 2]);
    expect(vector("ceil({1.5, -1.5, 2})")).toEqual([2, -1, 2]);
    expect(vector("round({0.5, -0.5, 1.2})")).toEqual([1, -1, 1]);
    expect(vector("rint({0.5, 1.5, 2.5})")).toEqual([0, 2, 2]);
    expect(vector("trunc({1.7, -1.7, 0})")).toEqual([1, -1, 0]);
    expect(vector("frac({1.25, -0.25, 3})")).toEqual([0.25, 0.75, 0]);
  });
});

describe("powers and logarithms", () => {
  it.each([
    ["pow(2, 10)", 1024],
    ["sqrt(16)", 4],
    ["cbrt(-27)", -3],
    ["exp(0)", 1],
    ["log(exp(2))", 2],
    ["log10(1000)", 3],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("bad input gives NaN or infinity, as IEEE floats do", () => {
    // houdini-check
    expect(pointValue("f@x = sqrt(-1);", "x")).toEqual([NaN]);
    expect(pointValue("f@x = log(0);", "x")).toEqual([-Infinity]);
    expect(int("isnan(sqrt(-1))")).toBe(1);
    expect(int("isfinite(log(0))")).toBe(0);
  });

  it("works on vectors", () => {
    expect(vector("pow({2, 3, 4}, 2)")).toEqual([4, 9, 16]);
    expect(vector("pow({2, 3, 4}, {1, 2, 0.5})")).toEqual([2, 9, 2]);
    expect(vector("sqrt({4, 9, 16})")).toEqual([2, 3, 4]);
    expect(vector("cbrt({8, -8, 1})")).toEqual([2, -2, 1]);
    expect(vector("exp({0, 0, 0})")).toEqual([1, 1, 1]);
    expect(vector("log({1, 1, 1})")).toEqual([0, 0, 0]);
    expect(vector("log10({1, 10, 100})")).toEqual([0, 1, 2]);
  });
});

describe("trigonometry, units, tests", () => {
  it.each([
    ["sin(radians(90))", 1],
    ["cos(0)", 1],
    ["tan(radians(45))", 1],
    ["degrees(asin(1))", 90],
    ["degrees(acos(0))", 90],
    ["degrees(atan(1))", 45],
    ["degrees(atan(1, -1))", 135],
    ["degrees(atan2(-1, -1))", -135],
    ["sinh(0)", 0],
    ["cosh(0)", 1],
    ["tanh(100)", 1],
    ["radians(180)", 3.14159],
    ["degrees(3.14159265358979)", 180],
  ])("%s", (expression, expected) => {
    expect(float(expression)).toBe(expected);
  });

  it("works on vectors", () => {
    expect(vector("sin({0, 0, 0})")).toEqual([0, 0, 0]);
    expect(vector("degrees(atan2({1, 0, -1}, {0, 1, 0}))")).toEqual([90, 0, -90]);
    expect(vector("degrees(radians({90, 180, -45}))")).toEqual([90, 180, -45]);
  });

  it("isnan and isfinite give ints", () => {
    expect(typeOfLast("isnan(1.0);")).toBe("int");
    expect([int("isnan(1)"), int("isfinite(1)")]).toEqual([0, 1]);
  });
});

describe("math functions", () => {
  it("leave their arguments unchanged", () => {
    const source = "vector a = {-1.5, 2, 0.5}; v@b = floor(a); v@c = clamp(a, 0, 1); v@d = lerp(a, {0, 0, 0}, 0.5); v@a = a;";
    expect(pointValue(source, "a")).toEqual([-1.5, 2, 0.5]);
  });

  it("work in a parm expression", () => {
    expect(evaluateExpression("clamp(sin(0) + max(1, 2, 3), 0, 2)")).toEqual({ ok: true, value: { type: "float", value: 2 }, problems: [] });
  });
});

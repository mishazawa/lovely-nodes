import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { noise, vnoise } from "./runtime-noise.js";
import { errorsOf, pointValue, typeOfLast } from "./snippet.test-helpers.js";

/** Positions scattered over a few units, never on the lattice. */
function samples(dimensions: number, count: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < count; i++) {
    out.push(Array.from({ length: dimensions }, (_, d) => Math.sin(i * 12.9898 + d * 78.233) * 37.5));
  }
  return out;
}

describe("noise (the helper)", () => {
  it.each([1, 2, 3, 4])("stays in 0 … 1 and centres on 0.5 in %i dimensions", (dimensions) => {
    let sum = 0;
    let low = 1;
    let high = 0;
    const positions = samples(dimensions, 4000);
    for (const p of positions) {
      const n = noise(p);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      sum += n;
      low = Math.min(low, n);
      high = Math.max(high, n);
    }
    expect(sum / positions.length).toBeCloseTo(0.5, 1);
    // Not flat: it uses a good part of the range.
    expect(high - low).toBeGreaterThan(0.4);
  });

  it("is the same for the same position, and 0.5 on the lattice", () => {
    expect(noise([1.3, 2.7, -4.1])).toBe(noise([1.3, 2.7, -4.1]));
    expect(noise([3])).toBe(0.5);
    expect(noise([2, -5, 7])).toBe(0.5);
  });

  it("is smooth: a small step changes the value a little, also across a cell border", () => {
    for (const p of [[0.4, 1.2, 3.3], [0.999, 1.2, 3.3], [-0.001, 5.5, 2.5]]) {
      const next = [(p[0] as number) + 0.002, p[1] as number, p[2] as number];
      expect(Math.abs(noise(p) - noise(next))).toBeLessThan(0.01);
    }
  });

  it("differs between positions and between the channels of vector noise", () => {
    expect(noise([0.5, 0.5, 0.5])).not.toBe(noise([1.5, 0.5, 0.5]));
    const [x, y, z] = vnoise([0.3, 0.6, 0.9]);
    expect(x).not.toBe(y);
    expect(y).not.toBe(z);
  });

  it("gives a number for positions that are not numbers", () => {
    expect(noise([NaN, Infinity, 0.5])).toBe(noise([0, 0, 0.5]));
  });
});

describe("noise (in a snippet)", () => {
  it("takes a float, two floats, a vector or a vector4", () => {
    expect(pointValue("f@n = noise(0.5);", "n")).toEqual([Math.fround(noise([0.5]))]);
    expect(pointValue("f@n = noise(0.5, 1.5);", "n")).toEqual([Math.fround(noise([0.5, 1.5]))]);
    expect(pointValue("f@n = noise({0.5, 1.5, 2.5});", "n")).toEqual([Math.fround(noise([0.5, 1.5, 2.5]))]);
    expect(pointValue("f@n = noise({0.5, 1.5, 2.5, 3.5});", "n")).toEqual([Math.fround(noise([0.5, 1.5, 2.5, 3.5]))]);
    expect(pointValue("f@n = noise(2);", "n")).toEqual([0.5]);
  });

  it("gives a float or a vector, as the context asks", () => {
    expect(pointValue("v@c = noise({0.5, 1.5, 2.5});", "c")).toEqual(vnoise([0.5, 1.5, 2.5]).map(Math.fround));
    expect(pointValue("@P.y = noise(@P + 0.5);", "P")).toEqual([0, Math.fround(noise([0.5, 0.5, 0.5])), 0]);
    expect(typeOfLast("vector(noise(1.5));")).toBe("vector");
    expect(typeOfLast("float(noise(1.5));")).toBe("float");
  });

  it("takes the type from the context through arithmetic", () => {
    // houdini-check: SideFX documents only a direct assignment and a cast.
    const f = Math.fround(noise([0.5, 1.5, 2.5]));
    const v = vnoise([0.5, 1.5, 2.5]);
    expect(pointValue("f@n = noise({0.5, 1.5, 2.5}) * 2;", "n")).toEqual([Math.fround(noise([0.5, 1.5, 2.5]) * 2)]);
    expect(pointValue("f@n = 1 - -noise({0.5, 1.5, 2.5});", "n")).toEqual([Math.fround(1 + noise([0.5, 1.5, 2.5]))]);
    expect(pointValue("@P.y += noise({0.5, 1.5, 2.5}) * 1;", "P")).toEqual([0, f, 0]);
    expect(pointValue("float n = 1; n *= noise({0.5, 1.5, 2.5}); f@n = n;", "n")).toEqual([f]);
    expect(pointValue("f@n = @ptnum == 0 ? noise({0.5, 1.5, 2.5}) * 1 : 0;", "n")).toEqual([f]);
    expect(pointValue("v@c = noise({0.5, 1.5, 2.5}) * 2;", "c")).toEqual(v.map((x) => Math.fround(x * 2)));
    expect(pointValue("v@c = vector(noise({0.5, 1.5, 2.5}) * 2);", "c")).toEqual(v.map((x) => Math.fround(x * 2)));
    expect(pointValue("@P += noise({0.5, 1.5, 2.5});", "P")).toEqual(v.map(Math.fround));
  });

  it("an int context takes the float noise", () => {
    // houdini-check
    expect(pointValue("i@n = noise({0.5, 1.5, 2.5}) * 100;", "n")).toBe(Math.trunc(noise([0.5, 1.5, 2.5]) * 100));
  });

  it("is ambiguous with no context to choose from", () => {
    const ambiguous = /^ambiguous call noise\(vector\); candidates: float noise\(vector\); vector noise\(vector\)/;
    expect(errorsOf("printf('%g', noise(@P));")[0]).toMatch(ambiguous);
    expect(errorsOf("printf('%g', noise(@P) * 2);")[0]).toMatch(ambiguous);
    expect(errorsOf("f@n = noise(@P) > 0.5;")[0]).toMatch(ambiguous);
    expect(errorsOf("f@n = noise(noise(@P));")[0]).toMatch(ambiguous);
    expect(errorsOf("f@n = noise(vector(noise(@P)));")).toEqual([]);
    expect(errorsOf("f@n = float(noise(@P)) > 0.5;")).toEqual([]);
  });

  it("works in a parm expression", () => {
    expect(evaluateExpression("float(noise(0.5))")).toEqual({ ok: true, value: { type: "float", value: noise([0.5]) }, problems: [] });
  });
});

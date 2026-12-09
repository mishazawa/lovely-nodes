import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { rand, random, vrand, vrandom } from "./runtime-random.js";
import { errorsOf, pointColumn, pointValue, typeOfLast } from "./snippet.test-helpers.js";
import { geometryFromArrays } from "../geometry/index.js";

/** Checks every value is in 0 … 1 with 1 excluded, spread over the range with a mean near 0.5. */
function expectUniform(values: readonly number[]): void {
  let sum = 0;
  let low = 1;
  let high = 0;
  for (const v of values) {
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
    expect(Math.fround(v)).toBeLessThan(1);
    sum += v;
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  expect(sum / values.length).toBeCloseTo(0.5, 1);
  expect(low).toBeLessThan(0.01);
  expect(high).toBeGreaterThan(0.99);
}

describe("rand (the helper)", () => {
  it("is in 0 … 1, 1 excluded, and uniform, for seeds of every size", () => {
    for (let size = 1; size <= 4; size++) {
      const values = Array.from({ length: 5000 }, (_, i) => rand(Array.from({ length: size }, (_, d) => i * 0.37 + d)));
      expectUniform(values);
    }
  });

  it("is the same for the same seed and unrelated for the smallest change", () => {
    expect(rand([1.5])).toBe(rand([1.5]));
    expect(rand([1.5])).not.toBe(rand([Math.fround(1.5) + 2 ** -22]));
    expect(rand([1])).not.toBe(rand([2]));
    expect(rand([1, 2])).not.toBe(rand([2, 1]));
  });

  it("gives unrelated components, the first equal to the float", () => {
    const [x, y, z, w] = vrand([3.25], 4);
    expect(x).toBe(rand([3.25]));
    expect(new Set([x, y, z, w]).size).toBe(4);
    expect(vrand([3.25], 2)).toEqual([x, y]);
  });

  it("takes -0 as 0 and values that are not numbers as 0", () => {
    expect(rand([-0])).toBe(rand([0]));
    expect(rand([NaN])).toBe(rand([0]));
    expect(rand([Infinity, 1])).toBe(rand([0, 1]));
  });
});

describe("random (the helper)", () => {
  it("is in 0 … 1, 1 excluded, and uniform, in 1 to 4 dimensions", () => {
    for (let size = 1; size <= 4; size++) {
      const values = Array.from({ length: 5000 }, (_, i) => random(Array.from({ length: size }, (_, d) => i + d * 1000)));
      expectUniform(values);
    }
  });

  it("changes only from one whole number to the next", () => {
    expect(random([2.1, 3.9])).toBe(random([2, 3]));
    expect(random([-0.5])).toBe(random([-1]));
    expect(random([2])).not.toBe(random([3]));
    expect(vrandom([1.7, 2.2, 3.5], 3)).toEqual(vrandom([1, 2, 3], 3));
  });

  it("is unrelated to rand", () => {
    expect(random([5])).not.toBe(rand([5]));
  });
});

describe("rand and random (in a snippet)", () => {
  it("rand takes a float, two floats, a vector2, a vector or a vector4", () => {
    expect(pointValue("f@r = rand(0.5);", "r")).toEqual([Math.fround(rand([0.5]))]);
    expect(pointValue("f@r = rand(0.5, 2);", "r")).toEqual([Math.fround(rand([0.5, 2]))]);
    expect(pointValue("f@r = rand(set(0.5, 2));", "r")).toEqual([Math.fround(rand([0.5, 2]))]);
    expect(pointValue("f@r = rand({0.5, 2, 3});", "r")).toEqual([Math.fround(rand([0.5, 2, 3]))]);
    expect(pointValue("f@r = rand({0.5, 2, 3, 4});", "r")).toEqual([Math.fround(rand([0.5, 2, 3, 4]))]);
    expect(pointValue("f@r = rand(3);", "r")).toEqual([Math.fround(rand([3]))]);
  });

  it("rand gives a float, vector2, vector or vector4, as the context asks", () => {
    expect(pointValue("v@c = rand(0.5);", "c")).toEqual(vrand([0.5], 3).map(Math.fround));
    expect(pointValue("u@c = rand(0.5);", "c")).toEqual(vrand([0.5], 2).map(Math.fround));
    expect(pointValue("p@c = rand(0.5);", "c")).toEqual(vrand([0.5], 4).map(Math.fround));
    expect(typeOfLast("vector2(rand(1.5));")).toBe("vector2");
    expect(typeOfLast("float(rand(1.5));")).toBe("float");
    // houdini-check: an int context takes the float rand.
    expect(pointValue("i@n = rand(0.5) * 10;", "n")).toBe(Math.trunc(rand([0.5]) * 10));
    expect(errorsOf("printf('%g', rand(0.5));")[0]).toMatch(/^ambiguous call rand\(float\)/);
  });

  it("rand differs per point when seeded by the point number", () => {
    const geometry = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] });
    const column = pointColumn("f@r = rand(@ptnum);", "r", geometry);
    expect(column).toEqual([0, 1, 2].map((i) => [Math.fround(rand([i]))]));
  });

  it("random takes ints, floats, vectors and vector4s, and floors", () => {
    expect(pointValue("f@r = random(3);", "r")).toEqual([Math.fround(random([3]))]);
    expect(pointValue("f@r = random(3.7);", "r")).toEqual([Math.fround(random([3]))]);
    expect(pointValue("f@r = random(3, 4);", "r")).toEqual([Math.fround(random([3, 4]))]);
    expect(pointValue("f@r = random(3.2, 4.9);", "r")).toEqual([Math.fround(random([3, 4]))]);
    expect(pointValue("f@r = random({1.5, 2.5, 3.5});", "r")).toEqual([Math.fround(random([1, 2, 3]))]);
    expect(pointValue("f@r = random({1.5, 2.5, 3.5, 4.5});", "r")).toEqual([Math.fround(random([1, 2, 3, 4]))]);
  });

  it("random gives a float, vector or vector4, and a vector2 from an int", () => {
    expect(pointValue("v@c = random({1.5, 2.5, 3.5});", "c")).toEqual(vrandom([1, 2, 3], 3).map(Math.fround));
    expect(pointValue("p@c = random(7);", "c")).toEqual(vrandom([7], 4).map(Math.fround));
    expect(pointValue("u@c = random(7);", "c")).toEqual(vrandom([7], 2).map(Math.fround));
    expect(errorsOf("u@c = random(7.5);")[0]).toMatch(/^ambiguous call random\(float\)/);
  });

  it("leaves its arguments unchanged", () => {
    expect(pointValue("vector s = {1, 2, 3}; v@c = rand(s); v@s = s;", "s")).toEqual([1, 2, 3]);
  });

  it("works in a parm expression", () => {
    expect(evaluateExpression("float(rand(2.5))")).toEqual({ ok: true, value: { type: "float", value: rand([2.5]) }, problems: [] });
    expect(evaluateExpression("float(random(2.5))")).toEqual({ ok: true, value: { type: "float", value: random([2]) }, problems: [] });
  });
});

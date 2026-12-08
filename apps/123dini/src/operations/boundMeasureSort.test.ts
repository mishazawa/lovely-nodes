// Bound, Measure and Sort. Inputs are unchanged afterwards.
import { describe, expect, it } from "vitest";
import { cubeFixture, getAttribute, linePointsFixture, positions, quadFixture } from "../geometry/index.js";
import { bound } from "./bound.js";
import type { Operation, Parms } from "./declaration.js";
import { measure } from "./measure.js";
import { sort } from "./sort.js";

function parmsOf(operation: Operation, overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

const xs = (g: ReturnType<typeof quadFixture>) => Array.from({ length: g.points.count }, (_, i) => positions(g).values[i * 3] as number);

describe("Bound", () => {
  it("boxes the input, padded", () => {
    const result = bound.run([cubeFixture()], parmsOf(bound, { minpadx: 1, maxpady: 2 }));
    expect(result.problems).toEqual([]);
    expect(result.geometry.primitives.count).toBe(6);
    expect(Math.min(...xs(result.geometry))).toBe(-1.5);
  });

  it("boxes a group only, and warns when it is empty", () => {
    const result = bound.run([cubeFixture()], parmsOf(bound, { group: "0 1", grouptype: "points" }));
    expect(Math.max(...xs(result.geometry))).toBe(0.5);
    expect(bound.run([cubeFixture()], parmsOf(bound, { group: "^*", grouptype: "points" })).problems).toHaveLength(1);
  });
});

describe("Measure", () => {
  it("writes area or perimeter to a primitive attribute", () => {
    const quad = quadFixture();
    const area = getAttribute(measure.run([quad], parmsOf(measure, { measure: "area" })).geometry, "primitive", "area");
    expect(area?.type === "float" ? Array.from(area.values) : undefined).toEqual([1]);
    const named = getAttribute(measure.run([quad], parmsOf(measure, { attribname: "len" })).geometry, "primitive", "len");
    expect(named?.type === "float" ? Array.from(named.values) : undefined).toEqual([4]);
    expect(getAttribute(quad, "primitive", "area")).toBeUndefined();
  });
});

describe("Sort", () => {
  it("sorts points by X, reverses, and leaves the input as it was", () => {
    const line = linePointsFixture(4);
    const reversed = sort.run([line], parmsOf(sort, { ptsort: "reverse" })).geometry;
    expect(xs(reversed)).toEqual(xs(line).slice().reverse());
    const byX = sort.run([reversed], parmsOf(sort, { ptsort: "x" })).geometry;
    expect(xs(byX)).toEqual(xs(line));
    expect(xs(sort.run([line], parmsOf(sort, { pointrev: true })).geometry)).toEqual(xs(line).slice().reverse());
  });

  it("shuffles the same way for the same seed", () => {
    const line = linePointsFixture(20);
    const a = xs(sort.run([line], parmsOf(sort, { ptsort: "random", pointseed: 3 })).geometry);
    expect(xs(sort.run([line], parmsOf(sort, { ptsort: "random", pointseed: 3 })).geometry)).toEqual(a);
    expect(a.slice().sort((p, q) => p - q)).toEqual(xs(line));
    expect(a).not.toEqual(xs(line));
  });

  it("sorts primitives along a vector and warns about a missing attribute", () => {
    const cube = cubeFixture();
    const result = sort.run([cube], parmsOf(sort, { primsort: "vector", primdirx: 0, primdiry: 1, primdirz: 0 }));
    expect(result.geometry.primitives.count).toBe(6);
    expect(sort.run([cube], parmsOf(sort, { primsort: "attribute", primattrib: "nope" })).problems).toHaveLength(1);
  });
});

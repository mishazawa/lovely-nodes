// Add: points from a multiparm appended after the input's; primitives deleted, points kept;
// unused points removed. Inputs are unchanged afterwards.
import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, geometryFromArrays, positions, quadFixture, withGroup } from "../geometry/index.js";
import { add } from "./add.js";
import type { Parms } from "./declaration.js";

function parmsOf(overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of add.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, points: 0, ...overrides };
}

/** The multiparm's parms for these points, each on unless listed in `off`. */
function points(list: readonly (readonly [number, number, number])[], off: readonly number[] = []): Parms {
  const parms: Record<string, number | boolean> = { points: list.length };
  list.forEach(([x, y, z], i) => {
    const n = i + 1;
    Object.assign(parms, { [`usept${n}`]: !off.includes(n), [`pt${n}x`]: x, [`pt${n}y`]: y, [`pt${n}z`]: z });
  });
  return parms;
}

describe("Add", () => {
  it("makes just the listed points with no input", () => {
    const result = add.run([], parmsOf(points([[0, 0, 0], [1, 2, 3], [4, 0, 0]])));
    expect(result.problems).toEqual([]);
    expect(result.geometry.points.count).toBe(3);
    expect(result.geometry.primitives.count).toBe(0);
    expect(Array.from(positions(result.geometry).values)).toEqual([0, 0, 0, 1, 2, 3, 4, 0, 0]);
    expect(checkGeometry(result.geometry)).toEqual([]);
  });

  it("appends the points after the input's and keeps its primitives", () => {
    const quad = quadFixture();
    const result = add.run([quad], parmsOf(points([[5, 5, 5]])));
    expect(result.geometry.points.count).toBe(5);
    expect(result.geometry.primitives.count).toBe(1);
    expect(Array.from(positions(result.geometry).values.slice(12))).toEqual([5, 5, 5]);
    expect(quad.points.count).toBe(4);
  });

  it("deletes the geometry but keeps the points, with their groups", () => {
    const cube = withGroup(cubeFixture(), "point", "corner", Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0));
    const result = add.run([cube], parmsOf({ keep: true }));
    expect(result.geometry.points.count).toBe(8);
    expect(result.geometry.vertices.count).toBe(0);
    expect(result.geometry.primitives.count).toBe(0);
    expect(Array.from(result.geometry.points.groups.get("corner") ?? [])).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(Array.from(positions(result.geometry).values)).toEqual(Array.from(positions(cube).values));
    expect(cube.primitives.count).toBe(6);
    expect(checkGeometry(result.geometry)).toEqual([]);
  });

  it("removes the input's unused points but keeps the added ones", () => {
    const loose = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [9, 9, 9]], polygons: [[0, 1, 2]] });
    const result = add.run([loose], parmsOf({ remove: true, ...points([[7, 7, 7]]) }));
    expect(result.geometry.points.count).toBe(4);
    expect(Array.from(positions(result.geometry).values.slice(9))).toEqual([7, 7, 7]);
    // With the primitives deleted too, nothing of the input is used.
    expect(add.run([loose], parmsOf({ keep: true, remove: true })).geometry.points.count).toBe(0);
  });

  it("leaves out a point whose Use Point is off", () => {
    const result = add.run([], parmsOf(points([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [2])));
    expect(Array.from(positions(result.geometry).values)).toEqual([1, 2, 3, 7, 8, 9]);
    expect(result.problems).toEqual([]);
  });
});

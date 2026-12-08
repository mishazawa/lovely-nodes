import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, geometryFromArrays, positions, quadFixture, withGroup, type Geometry } from "../geometry/index.js";
import { blast } from "./blast.js";
import type { Parms } from "./declaration.js";

function run(input: Geometry, overrides: Parms) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of blast.declaration.parms) parms[parm.name] = parm.default;
  const result = blast.run([input], { ...parms, ...overrides });
  expect(result.problems).toEqual([]);
  expect(checkGeometry(result.geometry)).toEqual([]);
  return result.geometry;
}

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
}

/** Two triangles sharing an edge (points 1 and 2), and a loose point 4. */
function twoTriangles(): Geometry {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [9, 9, 9]],
    polygons: [[0, 1, 2], [1, 3, 2]],
  });
}

describe("Blast", () => {
  it("deletes nothing with an empty Group", () => {
    const cube = cubeFixture();
    expect(run(cube, { group: "" })).toBe(cube);
  });

  it("deletes primitives by number, and the points only they used", () => {
    const input = twoTriangles();
    const result = run(input, { group: "0" });
    expect(counts(result)).toEqual([4, 3, 1]);
    // Point 0 went; the shared points and the loose point stay, renumbered in order.
    expect(Array.from(positions(result).values)).toEqual([1, 0, 0, 0, 0, 1, 1, 0, 1, 9, 9, 9]);
    expect(counts(input)).toEqual([5, 6, 2]);
  });

  it("keeps the points with Delete Unused Points off", () => {
    expect(counts(run(twoTriangles(), { group: "0", removeunused: false }))).toEqual([5, 3, 1]);
  });

  it("deletes everything else with Delete Non Selected", () => {
    const cube = cubeFixture();
    const result = run(cube, { group: "2", negate: true });
    expect(counts(result)).toEqual([4, 4, 1]);
  });

  it("deletes everything with an empty Group and Delete Non Selected", () => {
    expect(counts(run(twoTriangles(), { group: "", negate: true }))).toEqual([1, 0, 0]);
  });

  it("deletes points by group, with their vertices; a polygon keeps its other corners", () => {
    const mask = Uint8Array.of(1, 0, 0, 0);
    const quad = withGroup(quadFixture(), "point", "corner", mask);
    const result = run(quad, { group: "corner" });
    expect(counts(result)).toEqual([3, 3, 1]);
  });

  it("deletes a primitive that loses every vertex to deleted points", () => {
    const result = run(twoTriangles(), { group: "0-2", grouptype: "points" });
    expect(counts(result)).toEqual([2, 1, 1]);
  });
});

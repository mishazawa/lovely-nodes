import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { halfEdgeIndex } from "./halfEdges.js";
import { subdivide } from "./subdivide.js";
import { withAttribute } from "./withAttribute.js";

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
}

function point(geometry: Geometry, i: number): number[] {
  return Array.from(positions(geometry).values.subarray(i * 3, i * 3 + 3)).map((v) => Math.round(v * 10000) / 10000);
}

describe("subdivide", () => {
  it("turns a cube into 24 quads of a closed surface, corners pulled in by the Catmull-Clark rule", () => {
    const cube = cubeFixture();
    const result = subdivide(cube, { depth: 1, boundary: "edgesAndCorners" });
    expect(checkGeometry(result)).toEqual([]);
    // 8 moved corners, 6 face points, 12 edge points.
    expect(counts(result)).toEqual([26, 96, 24]);
    const index = halfEdgeIndex(result);
    for (let h = 0; h < result.vertices.count; h++) expect(index.equivalentCount[h]).toBe(2);
    const r = Math.round((5 / 18) * 10000) / 10000;
    expect(point(result, 7)).toEqual([r, r, r]);
    expect(point(cube, 7)).toEqual([0.5, 0.5, 0.5]);
  });

  it("goes as many levels deep as asked, and nowhere with 0", () => {
    expect(subdivide(cubeFixture(), { depth: 2, boundary: "edgesAndCorners" }).primitives.count).toBe(96);
    const cube = cubeFixture();
    expect(subdivide(cube, { depth: 0, boundary: "edgesAndCorners" })).toBe(cube);
  });

  it("keeps the corners of an open quad, or rounds them with edges only", () => {
    const kept = subdivide(quadFixture(), { depth: 1, boundary: "edgesAndCorners" });
    expect(counts(kept)).toEqual([9, 16, 4]);
    expect(point(kept, 0)).toEqual([-0.5, 0, -0.5]);
    const rounded = subdivide(quadFixture(), { depth: 1, boundary: "edgesOnly" });
    expect(point(rounded, 0)).toEqual([-0.375, 0, -0.375]);
  });

  it("interpolates vertex attributes linearly across a face", () => {
    const uv = createAttribute("vector", 4);
    uv.values.set([0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0]);
    const result = subdivide(withAttribute(quadFixture(), "vertex", "uv", uv), { depth: 1, boundary: "edgesAndCorners" });
    const out = getAttribute(result, "vertex", "uv");
    if (out === undefined || out.type !== "vector") throw new Error("uv is missing");
    // The first quad: corner, edge, centre, edge.
    expect(Array.from(out.values.subarray(0, 12))).toEqual([0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5, 0, 0]);
  });

  it("subdivides only the chosen faces and leaves the points of the others in place", () => {
    const result = subdivide(cubeFixture(), { depth: 1, boundary: "edgesAndCorners", primitives: Uint8Array.from([0, 0, 0, 0, 0, 1]) });
    expect(checkGeometry(result)).toEqual([]);
    expect(result.primitives.count).toBe(9);
    for (let i = 0; i < 8; i++) expect(point(result, i).map(Math.abs)).toEqual([0.5, 0.5, 0.5]);
  });

  it("passes polylines through", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], polygons: [[0, 1]], open: [0] });
    expect(subdivide(line, { depth: 2, boundary: "edgesAndCorners" })).toBe(line);
  });
});

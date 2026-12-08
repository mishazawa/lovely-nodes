import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry, geometryFromArrays, gridFixture, linePointsFixture, quadFixture } from "../geometry/index.js";
import { meshBuffers, polygonNormal } from "./meshBuffers.js";

/** The `xyz` triples of a flat array, as plain arrays. */
function triples(values: Float32Array): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < values.length; i += 3) out.push([values[i] as number, values[i + 1] as number, values[i + 2] as number]);
  return out;
}

describe("polygonNormal", () => {
  it("follows the counter-clockwise winding (right-hand rule)", () => {
    const quad = quadFixture();
    const p = quad.points.attributes.get("P");
    if (p === undefined || p.type === "string") throw new Error("no P");
    expect(polygonNormal(p.values as Float32Array, quad.vertexPoint, 0, 4)).toEqual([0, 1, 0]);
  });

  it("is zero for a degenerate polygon", () => {
    const flat = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2]] });
    const p = flat.points.attributes.get("P");
    if (p === undefined || p.type === "string") throw new Error("no P");
    expect(polygonNormal(p.values as Float32Array, flat.vertexPoint, 0, 3)).toEqual([0, 0, 0]);
  });
});

describe("meshBuffers", () => {
  it("fans a quad into two triangles with one flat normal", () => {
    const buffers = meshBuffers(quadFixture());
    expect(triples(buffers.trianglePositions)).toEqual([
      [-0.5, 0, -0.5],
      [-0.5, 0, 0.5],
      [0.5, 0, 0.5],
      [-0.5, 0, -0.5],
      [0.5, 0, 0.5],
      [0.5, 0, -0.5],
    ]);
    expect(triples(buffers.triangleNormals)).toEqual(new Array(6).fill([0, 1, 0]));
    expect(buffers.edgePositions.length / 6).toBe(4);
    expect(buffers.loosePointPositions.length).toBe(0);
  });

  it("gives a cube 12 outward-facing triangles and 12 edges, each shared edge once", () => {
    const buffers = meshBuffers(cubeFixture());
    expect(buffers.trianglePositions.length / 9).toBe(12);
    expect(buffers.edgePositions.length / 6).toBe(12);
    // Every normal points away from the centre: same sign as the corner it sits on.
    const corners = triples(buffers.trianglePositions);
    const normals = triples(buffers.triangleNormals);
    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i] as number[];
      const normal = normals[i] as number[];
      expect(corner[0]! * normal[0]! + corner[1]! * normal[1]! + corner[2]! * normal[2]!).toBeCloseTo(0.5);
    }
  });

  it("shares interior edges of a grid", () => {
    // 3 × 3 points, 4 quads: 12 distinct edges.
    expect(meshBuffers(gridFixture(3, 3)).edgePositions.length / 6).toBe(12);
  });

  it("draws points no vertex refers to as loose points", () => {
    const buffers = meshBuffers(linePointsFixture(5));
    expect(buffers.trianglePositions.length).toBe(0);
    expect(buffers.edgePositions.length).toBe(0);
    expect(buffers.loosePointPositions.length / 3).toBe(5);
  });

  it("draws a two-vertex polygon as one segment and does not fill it", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [5, 5, 5]], polygons: [[0, 1]] });
    const buffers = meshBuffers(line);
    expect(buffers.trianglePositions.length).toBe(0);
    expect(triples(buffers.edgePositions)).toEqual([[0, 0, 0], [1, 0, 0]]);
    expect(triples(buffers.loosePointPositions)).toEqual([[5, 5, 5]]);
  });

  it("handles empty geometry", () => {
    const buffers = meshBuffers(emptyGeometry());
    expect(buffers.trianglePositions.length + buffers.edgePositions.length + buffers.loosePointPositions.length).toBe(0);
  });

  it("does not change the geometry", () => {
    const cube = cubeFixture();
    const before = Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values);
    meshBuffers(cube);
    expect(Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values)).toEqual(before);
  });
});

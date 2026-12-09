import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { fusePoints } from "./fusePoints.js";
import { positions } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

// Two quads side by side, each with its own copy of the shared edge's points (1 = 4, 2 = 7, off by 0.0004).
const apart = geometryFromArrays({
  points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [1.0004, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0]],
  polygons: [[0, 1, 2, 3], [4, 5, 6, 7]],
  pointAttributes: { id: { type: "int", values: [0, 1, 2, 3, 4, 5, 6, 7] } },
});

const ALL = { distance: 0.001, removeDegenerate: true };

describe("fusePoints", () => {
  it("fuses near points into the lowest of them, at their average, and rewires the vertices", () => {
    const { geometry, fused } = fusePoints(apart, ALL);
    expect(fused).toBe(2);
    expect(checkGeometry(geometry)).toEqual([]);
    expect(geometry.points.count).toBe(6);
    expect([...geometry.vertexPoint]).toEqual([0, 1, 2, 3, 1, 4, 5, 2]);
    expect(positions(geometry).values[3]).toBeCloseTo(1.0002, 5);
    const id = geometry.points.attributes.get("id");
    expect(id?.type === "int" ? [...id.values] : []).toEqual([0, 1, 2, 3, 5, 6]);
  });

  it("fuses nothing beyond the distance, and only the allowed points", () => {
    // Points 2 and 7 are at one place; 1 and 4 are 0.0004 apart.
    expect(fusePoints(apart, { ...ALL, distance: 0.0001 }).fused).toBe(1);
    expect(fusePoints(apart, { ...ALL, points: new Uint8Array(8) }).geometry).toBe(apart);
    const some = fusePoints(apart, { ...ALL, points: Uint8Array.of(0, 1, 0, 0, 1, 0, 0, 0) });
    expect(some.fused).toBe(1);
  });

  it("removes repeated vertices and the primitives they leave degenerate", () => {
    // A triangle with two corners at one place, a quad with one edge collapsed, and a short polyline.
    const g = geometryFromArrays({
      points: [[0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0], [2, 0, 0], [2, 0, 0], [3, 0, 0], [3, 1, 0]],
      polygons: [[0, 1, 2], [2, 3, 0, 1], [4, 5]],
      open: [2],
    });
    const fusedAll = fusePoints(g, ALL).geometry;
    expect(checkGeometry(fusedAll)).toEqual([]);
    // The triangle and the polyline are gone; the quad is a triangle now.
    expect(fusedAll.primitives.count).toBe(1);
    expect(fusedAll.vertices.count).toBe(3);
    const kept = fusePoints(g, { ...ALL, removeDegenerate: false }).geometry;
    expect([...kept.primStart]).toEqual([0, 2, 5, 6]);
  });

  it("follows chains: points each near the next fuse into one", () => {
    const chain = geometryFromArrays({ points: [[0, 0, 0], [0.0008, 0, 0], [0.0016, 0, 0]] });
    const { geometry } = fusePoints(chain, ALL);
    expect(geometry.points.count).toBe(1);
    expect(positions(geometry).values[0]).toBeCloseTo(0.0008, 6);
  });
});

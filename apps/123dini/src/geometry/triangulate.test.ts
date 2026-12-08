import { describe, expect, it } from "vitest";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { triangulate, triangulateFacing, triangulatePolygon } from "./triangulate.js";

/** The triangle's area vector, half the cross product of its edges. */
function areaVector(geometry: Geometry, a: number, b: number, c: number): [number, number, number] {
  const p = positions(geometry).values;
  const at = (v: number, k: number) => p[(geometry.vertexPoint[v] as number) * 3 + k] as number;
  const e1 = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)] as const;
  const e2 = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)] as const;
  return [(e1[1] * e2[2] - e1[2] * e2[1]) / 2, (e1[2] * e2[0] - e1[0] * e2[2]) / 2, (e1[0] * e2[1] - e1[1] * e2[0]) / 2];
}

/** Every triangle's area along `axis`; all positive means every triangle keeps the polygon's winding. */
function areas(geometry: Geometry, axis: 0 | 1 | 2): number[] {
  const { vertices } = triangulate(geometry);
  const out: number[] = [];
  for (let t = 0; t < vertices.length / 3; t++) {
    out.push(areaVector(geometry, vertices[t * 3] as number, vertices[t * 3 + 1] as number, vertices[t * 3 + 2] as number)[axis]);
  }
  return out;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

// An L in the XY plane, counter-clockwise seen from +Z: area 3. A fan from corner 0
// (at the inner, reflex corner's neighbour) would cover the notch.
const ell = geometryFromArrays({
  points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]],
  polygons: [[0, 1, 2, 3, 4, 5]],
});

// A chevron whose first corner is the reflex one: a fan from it leaves the shape.
const chevron = geometryFromArrays({
  points: [[0, 1, 0], [-2, -1, 0], [0, 3, 0], [2, -1, 0]],
  polygons: [[0, 3, 2, 1]],
});

describe("triangulate", () => {
  it("cuts a convex quad into two triangles", () => {
    const quad = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], polygons: [[0, 1, 2, 3]] });
    const result = triangulate(quad);
    expect(result.vertices.length).toBe(6);
    expect([...result.primitives]).toEqual([0, 0]);
    expect(areas(quad, 2)).toEqual([0.5, 0.5]);
  });

  it("fills a concave L with n - 2 triangles that keep its winding and cover exactly its area", () => {
    const a = areas(ell, 2);
    expect(a).toHaveLength(4);
    for (const area of a) expect(area).toBeGreaterThan(0);
    expect(sum(a)).toBeCloseTo(3);
  });

  it("does not fan from a reflex first corner", () => {
    const a = areas(chevron, 2);
    expect(a).toHaveLength(2);
    for (const area of a) expect(area).toBeGreaterThan(0);
    // The chevron's area: the big triangle (8) minus the notch (4).
    expect(sum(a)).toBeCloseTo(4);
  });

  it("works in any plane and for either winding", () => {
    // The L turned into the XZ plane, wound so its normal is -Y.
    const lying = geometryFromArrays({
      points: [[0, 0, 0], [2, 0, 0], [2, 0, 1], [1, 0, 1], [1, 0, 2], [0, 0, 2]],
      polygons: [[0, 1, 2, 3, 4, 5]],
    });
    const a = areas(lying, 1);
    for (const area of a) expect(area).toBeLessThan(0);
    expect(sum(a)).toBeCloseTo(-3);
  });

  it("skips open polylines and polygons of fewer than three corners, numbering triangles by primitive", () => {
    const mixed = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
      polygons: [[0, 1, 2, 3], [0, 1], [0, 1, 2, 3], [0, 1, 2]],
      open: [2],
    });
    const result = triangulate(mixed);
    expect([...result.primitives]).toEqual([0, 0, 3]);
    expect([...result.vertices.subarray(6)]).toEqual([10, 11, 12]);
  });

  it("still gives n - 2 triangles for a polygon with no ear (a bow tie) or no area", () => {
    const out: number[] = [];
    const bowTie = new Float32Array([0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0]);
    triangulatePolygon(bowTie, new Int32Array([0, 1, 2, 3]), 0, 4, out);
    expect(out).toHaveLength(6);
    const flat: number[] = [];
    triangulatePolygon(new Float32Array(15), new Int32Array([0, 1, 2, 3, 4]), 0, 5, flat);
    expect(flat).toHaveLength(9);
    expect(new Set(flat)).toEqual(new Set([0, 1, 2, 3, 4]));
  });
});

describe("triangulateFacing", () => {
  it("gives what triangulatePolygon does, written into a typed array from an index", () => {
    const shapes = [ell, chevron, geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]] })];
    for (const shape of shapes) {
      const p = positions(shape).values;
      const end = shape.primStart[1] as number;
      const expected: number[] = [];
      triangulatePolygon(p, shape.vertexPoint, 0, end, expected);
      const [nx, ny, nz] = polygonNormal(p, shape.vertexPoint, 0, end);
      const out = new Int32Array(expected.length + 2).fill(-7);
      expect(triangulateFacing(p, shape.vertexPoint, 0, end, nx, ny, nz, out, 2)).toBe(expected.length + 2);
      expect(Array.from(out)).toEqual([-7, -7, ...expected]);
    }
  });

  it("writes nothing for fewer than three corners", () => {
    const out = new Int32Array(3);
    expect(triangulateFacing(new Float32Array(6), new Int32Array([0, 1]), 0, 2, 0, 0, 1, out, 1)).toBe(1);
    expect(Array.from(out)).toEqual([0, 0, 0]);
  });
});

// Sphere, Tube, Circle and Torus: counts, sound topology, faces facing out, and
// where Orientation and Center put them.
import { describe, expect, it } from "vitest";
import { checkGeometry, halfEdgeIndex, polygonNormal, positions, type Geometry } from "../geometry/index.js";
import { circle } from "./circle.js";
import type { Operation, Parms } from "./declaration.js";
import { sphere } from "./sphere.js";
import { torus } from "./torus.js";
import { tube } from "./tube.js";

function run(operation: Operation, overrides: Parms = {}): Geometry {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  const result = operation.run([], { ...parms, ...overrides });
  expect(result.problems).toEqual([]);
  expect(checkGeometry(result.geometry)).toEqual([]);
  return result.geometry;
}

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
}

/** Per primitive: its normal and the mean of its points. */
function faces(geometry: Geometry): { normal: [number, number, number]; centre: [number, number, number] }[] {
  const p = positions(geometry).values;
  const out = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    const centre: [number, number, number] = [0, 0, 0];
    for (let v = start; v < end; v++) {
      for (let k = 0; k < 3; k++) centre[k] = (centre[k] as number) + (p[(geometry.vertexPoint[v] as number) * 3 + k] as number) / (end - start);
    }
    out.push({ normal: polygonNormal(p, geometry.vertexPoint, start, end), centre });
  }
  return out;
}

const dot = (a: readonly number[], b: readonly number[]) => (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number) + (a[2] as number) * (b[2] as number);

/** Whether every edge is shared by exactly two faces, in opposite directions: a closed, consistently wound surface. */
function isClosedSurface(geometry: Geometry): boolean {
  const index = halfEdgeIndex(geometry);
  for (let h = 0; h < geometry.vertices.count; h++) if (index.equivalentCount[h] !== 2) return false;
  const seen = new Set<string>();
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = start; v < end; v++) {
      const key = `${geometry.vertexPoint[v]}>${geometry.vertexPoint[v + 1 < end ? v + 1 : start]}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}

function bounds(geometry: Geometry): { min: number[]; max: number[] } {
  const p = positions(geometry).values;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3] as number, p[i] as number);
    max[i % 3] = Math.max(max[i % 3] as number, p[i] as number);
  }
  return { min, max };
}

describe("sphere", () => {
  it("makes a UV sphere by default: rows of quads, triangles at the poles, all facing out", () => {
    const geometry = run(sphere, { rows: 5, cols: 6 });
    // 3 rings of 6 points and the two poles; 2 × 6 triangles and 2 × 6 quads.
    expect(counts(geometry)).toEqual([20, 84, 24]);
    expect(isClosedSurface(geometry)).toBe(true);
    for (const face of faces(geometry)) expect(dot(face.normal, face.centre)).toBeGreaterThan(0);
  });

  it("makes a subdivided icosahedron of 20 × Frequency² triangles on the sphere", () => {
    const geometry = run(sphere, { type: "poly", freq: 3 });
    expect(geometry.primitives.count).toBe(180);
    // Euler: V - E + F = 2 with E = 3F / 2.
    expect(geometry.points.count).toBe(2 + 180 / 2);
    expect(isClosedSurface(geometry)).toBe(true);
    for (const face of faces(geometry)) expect(dot(face.normal, face.centre)).toBeGreaterThan(0);
    const p = positions(geometry).values;
    for (let i = 0; i < geometry.points.count; i++) expect(Math.hypot(p[i * 3] as number, p[i * 3 + 1] as number, p[i * 3 + 2] as number)).toBeCloseTo(1);
  });

  it("stretches by Radius, turns by Orientation and moves by Center", () => {
    const { min, max } = bounds(run(sphere, { radx: 2, rady: 1, radz: 1, orient: "z", tx: 5 }));
    expect(min.map((v) => Math.round(v * 1000) / 1000)).toEqual([3, -1, -1]);
    expect(max.map((v) => Math.round(v * 1000) / 1000)).toEqual([7, 1, 1]);
    // Orientation Z puts the poles on Z: the point after the north pole's ring is at z = 1.
    const poles = run(sphere, { orient: "z" });
    expect(Array.from(positions(poles).values.subarray(0, 3)).map((v) => Math.round(v))).toEqual([0, 0, 1]);
  });
});

describe("tube", () => {
  it("makes rows × columns points and quads around Y, facing out, open at the ends", () => {
    const geometry = run(tube, { rows: 3, cols: 8 });
    expect(counts(geometry)).toEqual([24, 64, 16]);
    for (const face of faces(geometry)) expect(dot(face.normal, [face.centre[0], 0, face.centre[2]])).toBeGreaterThan(0);
    const { min, max } = bounds(geometry);
    expect([min[1], max[1]]).toEqual([-0.5, 0.5]);
  });

  it("closes both ends with caps facing away from each other", () => {
    const geometry = run(tube, { cols: 6, cap: true });
    expect(geometry.primitives.count).toBe(8);
    expect(isClosedSurface(geometry)).toBe(true);
    const all = faces(geometry);
    expect(all[6]!.normal[1]).toBeCloseTo(1);
    expect(all[7]!.normal[1]).toBeCloseTo(-1);
  });

  it("makes a cone from a zero top radius", () => {
    const geometry = run(tube, { rad1: 0, rad2: 2, cols: 4 });
    const p = positions(geometry).values;
    for (let i = 0; i < 4; i++) expect(Math.hypot(p[i * 3] as number, p[i * 3 + 2] as number)).toBeCloseTo(0);
    expect(bounds(geometry).max[0]).toBeCloseTo(2);
  });
});

describe("circle", () => {
  it("makes one closed polygon in the XY plane facing +Z", () => {
    const geometry = run(circle, { divs: 8 });
    expect(counts(geometry)).toEqual([8, 8, 1]);
    expect([...geometry.primClosed]).toEqual([1]);
    expect(faces(geometry)[0]!.normal[2]).toBeCloseTo(1);
  });

  it("faces +X in the YZ plane and +Y in the ZX plane", () => {
    expect(faces(run(circle, { orient: "yz" }))[0]!.normal[0]).toBeCloseTo(1);
    expect(faces(run(circle, { orient: "zx" }))[0]!.normal[1]).toBeCloseTo(1);
  });

  it("makes an open arc as a polyline and a sliced arc as a wedge through the centre", () => {
    const open = run(circle, { arc: "openarc", divs: 2, angle1: 0, angle2: 90 });
    expect([...open.primClosed]).toEqual([0]);
    expect(Array.from(positions(open).values).map((v) => Math.round(v * 1000) / 1000)).toEqual([1, 0, 0, 0.707, 0.707, 0, 0, 1, 0]);
    const sliced = run(circle, { arc: "slicedarc", divs: 2, angle1: 0, angle2: 90 });
    expect(counts(sliced)).toEqual([4, 4, 1]);
    expect([...sliced.primClosed]).toEqual([1]);
    expect(Array.from(positions(sliced).values.subarray(0, 3))).toEqual([0, 0, 0]);
  });
});

describe("torus", () => {
  it("makes rows × columns quads, a closed surface facing away from the ring through the tube", () => {
    const geometry = run(torus, { rows: 6, cols: 8 });
    expect(counts(geometry)).toEqual([48, 192, 48]);
    expect(isClosedSurface(geometry)).toBe(true);
    for (const face of faces(geometry)) {
      const [x, , z] = face.centre;
      const ring = Math.hypot(x, z);
      const fromRing = [face.centre[0] - x / ring, face.centre[1], face.centre[2] - z / ring];
      expect(dot(face.normal, fromRing)).toBeGreaterThan(0);
    }
  });
});

import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { halfEdgeIndex } from "./halfEdges.js";
import { polygonNormal } from "./polygonNormal.js";
import { polyExtrude, type ExtrudeOptions } from "./polyExtrude.js";

const DEFAULTS: ExtrudeOptions = {
  connected: true,
  distance: 1,
  inset: 0,
  twist: 0,
  divisions: 1,
  outputFront: true,
  outputBack: false,
  outputSide: true,
  frontGroup: "extrudeFront",
  sideGroup: "extrudeSide",
  backGroup: "extrudeBack",
};

// A unit square on the ground facing +Y.
const square = geometryFromArrays({ points: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]], polygons: [[0, 1, 2, 3]] });

// 2 × 2 quads on the ground facing +Y, points row by row along X: point (i, j) = 3j + i at (i, 0, j).
const quads = geometryFromArrays({
  points: Array.from({ length: 9 }, (_, n) => [n % 3, 0, Math.floor(n / 3)]),
  polygons: [[0, 3, 4, 1], [1, 4, 5, 2], [3, 6, 7, 4], [4, 7, 8, 5]],
});

function counts(g: Geometry): number[] {
  return [g.points.count, g.vertices.count, g.primitives.count];
}

function prim(g: Geometry, i: number): number[][] {
  const p = positions(g).values;
  const out: number[][] = [];
  for (let v = g.primStart[i] as number; v < (g.primStart[i + 1] as number); v++) {
    const at = (g.vertexPoint[v] as number) * 3;
    out.push([0, 1, 2].map((k) => Math.round((p[at + k] as number) * 1e4) / 1e4));
  }
  return out;
}

function normalOf(g: Geometry, i: number): number[] {
  return polygonNormal(positions(g).values, g.vertexPoint, g.primStart[i] as number, g.primStart[i + 1] as number).map((c) => Math.round(c * 1e4) / 1e4);
}

/** Every edge joined by exactly two faces, in opposite directions. */
function isClosedSurface(g: Geometry): boolean {
  const index = halfEdgeIndex(g);
  for (let h = 0; h < g.vertices.count; h++) if (index.equivalentCount[h] !== 2 || index.nextEquivalent[h] === h) return false;
  const seen = new Set<string>();
  for (let i = 0; i < g.primitives.count; i++) {
    const s = g.primStart[i] as number, e = g.primStart[i + 1] as number;
    for (let v = s; v < e; v++) {
      const key = `${g.vertexPoint[v]}>${g.vertexPoint[v + 1 < e ? v + 1 : s]}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}

describe("polyExtrude of faces", () => {
  it("pushes a square up into an open box: the front in its place, four outward walls, and the groups", () => {
    const g = polyExtrude(square, DEFAULTS);
    expect(checkGeometry(g)).toEqual([]);
    expect(counts(g)).toEqual([8, 20, 5]);
    expect(prim(g, 0).every((c) => c[1] === 1)).toBe(true);
    expect(normalOf(g, 0)).toEqual([0, 1, 0]);
    const outward = [1, 2, 3, 4].map((i) => {
      const n = normalOf(g, i);
      const c = prim(g, i).reduce((a, b) => a.map((x, k) => x + (b[k] as number) / 4), [0, 0, 0]);
      return n[0]! * (c[0]! - 0.5) + n[2]! * (c[2]! - 0.5);
    });
    for (const d of outward) expect(d).toBeGreaterThan(0);
    expect([...(g.primitives.groups.get("extrudeFront") ?? [])]).toEqual([1, 0, 0, 0, 0]);
    expect([...(g.primitives.groups.get("extrudeSide") ?? [])]).toEqual([0, 1, 1, 1, 1]);
    expect(g.primitives.groups.has("extrudeBack")).toBe(false);
  });

  it("closes the box with Output Back, the back facing down", () => {
    const g = polyExtrude(square, { ...DEFAULTS, outputBack: true });
    expect(counts(g)).toEqual([8, 24, 6]);
    expect(isClosedSurface(g)).toBe(true);
    expect(normalOf(g, 5)).toEqual([0, -1, 0]);
    expect([...(g.primitives.groups.get("extrudeBack") ?? [])]).toEqual([0, 0, 0, 0, 0, 1]);
  });

  it("moves connected faces as one piece, with walls only round its outline, and drops the inner point", () => {
    const g = polyExtrude(quads, DEFAULTS);
    expect(checkGeometry(g)).toEqual([]);
    // 9 front points and the 8 outline points under them; 4 fronts and 8 walls.
    expect(counts(g)).toEqual([17, 48, 12]);
    const individual = polyExtrude(quads, { ...DEFAULTS, connected: false });
    expect(counts(individual)).toEqual([25, 80, 20]);
  });

  it("insets the front's outline by the distance along the face, and twists it about the piece's normal", () => {
    const inset = polyExtrude(square, { ...DEFAULTS, inset: 0.1 });
    expect(prim(inset, 0)).toEqual([[0.1, 1, 0.1], [0.1, 1, 0.9], [0.9, 1, 0.9], [0.9, 1, 0.1]]);
    const twisted = polyExtrude(square, { ...DEFAULTS, twist: 90 });
    // Turned a quarter about +Y through the centre (0.5, 0.5): (0, 0) goes to (0, 1) in x, z.
    expect(prim(twisted, 0)[0]).toEqual([0, 1, 1]);
  });

  it("cuts the walls into Divisions rings", () => {
    const g = polyExtrude(square, { ...DEFAULTS, divisions: 3 });
    expect(checkGeometry(g)).toEqual([]);
    expect(counts(g)).toEqual([16, 52, 13]);
  });

  it("leaves primitives outside the group alone, and the input unchanged", () => {
    const g = polyExtrude(quads, { ...DEFAULTS, primitives: Uint8Array.of(1, 0, 0, 0) });
    expect(counts(g)).toEqual([13, 32, 8]);
    expect(prim(g, 1)).toEqual(prim(quads, 1));
    expect(quads.points.count).toBe(9);
  });
});

describe("polyExtrude of polylines", () => {
  const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2]], open: [0] });

  it("pushes an open polyline up into a ribbon wall, with its moved copy as the front", () => {
    const g = polyExtrude(line, { ...DEFAULTS, distance: 2 });
    expect(checkGeometry(g)).toEqual([]);
    expect(counts(g)).toEqual([6, 11, 3]);
    expect([...g.primClosed]).toEqual([0, 1, 1]);
    expect(prim(g, 0)).toEqual([[0, 2, 0], [1, 2, 0], [2, 2, 0]]);
    expect(prim(g, 1)).toEqual([[0, 0, 0], [1, 0, 0], [1, 2, 0], [0, 2, 0]]);
  });

  it("follows point N when there is one, and keeps the line itself with Output Back", () => {
    const withN = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0]],
      polygons: [[0, 1]],
      open: [0],
      pointAttributes: { N: { type: "vector", values: [[0, 0, 1], [0, 0, 1]] } },
    });
    const g = polyExtrude(withN, { ...DEFAULTS, outputBack: true });
    expect(prim(g, 0)).toEqual([[0, 0, 1], [1, 0, 1]]);
    expect(prim(g, 2)).toEqual([[0, 0, 0], [1, 0, 0]]);
  });
});

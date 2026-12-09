import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { edgePatternMask } from "./edgePattern.js";
import { cubeFixture, gridFixture } from "./fixtures.js";
import { positions, type Geometry } from "./geometry.js";
import { halfEdgeIndex } from "./halfEdges.js";
import { polyBevel, type BevelOptions } from "./polyBevel.js";
import { polygonNormal } from "./polygonNormal.js";

function bevel(geometry: Geometry, pattern: string, options: Partial<BevelOptions> = {}): Geometry {
  return polyBevel(geometry, { edges: edgePatternMask(geometry, pattern), distance: 0.1, divisions: 1, profile: "round", ...options });
}

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.primitives.count];
}

function isClosedSurface(geometry: Geometry): boolean {
  const index = halfEdgeIndex(geometry);
  for (let h = 0; h < geometry.vertices.count; h++) if (index.equivalentCount[h] !== 2) return false;
  return true;
}

/** Whether every face of a shape around the origin faces away from it. */
function facesOut(geometry: Geometry): boolean {
  const p = positions(geometry).values;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim]!;
    const end = geometry.primStart[prim + 1]!;
    const n = polygonNormal(p, geometry.vertexPoint, start, end);
    const c = [0, 0, 0];
    for (let v = start; v < end; v++) for (let k = 0; k < 3; k++) c[k]! += p[geometry.vertexPoint[v]! * 3 + k]! / (end - start);
    if (n[0]! * c[0]! + n[1]! * c[1]! + n[2]! * c[2]! <= 0) return false;
  }
  return true;
}

describe("polyBevel", () => {
  it("bevels one edge of a cube into a strip, the end faces gaining a corner", () => {
    const cube = cubeFixture();
    const result = bevel(cube, "p2-3");
    expect(checkGeometry(result)).toEqual([]);
    // The edge's two points become two each; one strip is added.
    expect(counts(result)).toEqual([10, 7]);
    expect(isClosedSurface(result)).toBe(true);
    expect(facesOut(result)).toBe(true);
    expect(counts(cube)).toEqual([8, 6]);
  });

  it("bevels every edge of a cube, closing each corner with a triangle", () => {
    const result = bevel(cubeFixture(), "*");
    expect(checkGeometry(result)).toEqual([]);
    // Three miter points per corner; 6 faces, 12 strips, 8 corner patches.
    expect(counts(result)).toEqual([24, 26]);
    expect(isClosedSurface(result)).toBe(true);
    expect(facesOut(result)).toBe(true);
    const p = positions(result).values;
    expect(Array.from(p.subarray(0, 3)).map((v) => Math.round(v * 1000) / 1000)).toEqual([-0.4, -0.4, -0.5]);
  });

  it("rounds the strips with Divisions, the profile on a circle of the distance", () => {
    const result = bevel(cubeFixture(), "*", { divisions: 3 });
    expect(checkGeometry(result)).toEqual([]);
    expect(counts(result)).toEqual([24 + 12 * 2 * 2, 6 + 36 + 8]);
    expect(isClosedSurface(result)).toBe(true);
    expect(facesOut(result)).toBe(true);
    const p = positions(result).values;
    // Every point lies within the cube, and on the rounded corner's sphere of radius 0.1 at most that far out.
    for (let i = 0; i < p.length; i++) expect(Math.abs(p[i]!)).toBeLessThanOrEqual(0.5 + 1e-6);
    let onArc = 0;
    for (let i = 0; i < p.length / 3; i++) {
      const d = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!].map((v) => Math.max(0, Math.abs(v) - 0.4));
      if (Math.abs(Math.hypot(...d) - 0.1) < 1e-4) onArc++;
    }
    expect(onArc).toBe(p.length / 3);
  });

  it("bevels a line of edges across a flat grid, ending on its border without patches", () => {
    const grid = gridFixture(3, 3);
    const result = bevel(grid, "p3-4-5");
    expect(checkGeometry(result)).toEqual([]);
    expect(counts(result)).toEqual([12, 6]);
    const p = positions(result).values;
    for (let i = 1; i < p.length; i += 3) expect(p[i]).toBeCloseTo(0);
  });

  it("gives the input back with no distance, no chosen edge, or only border edges", () => {
    const cube = cubeFixture();
    expect(bevel(cube, "*", { distance: 0 })).toBe(cube);
    expect(bevel(cube, "p0-7")).toBe(cube);
    const grid = gridFixture(3, 3);
    expect(bevel(grid, "p0-1")).toBe(grid);
  });
});

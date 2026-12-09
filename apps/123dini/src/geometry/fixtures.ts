// Small known geometries shared by tests and, later, the Test Geometry node.
// Winding: counter-clockwise seen from the side the face points to (right-hand rule
// gives the outward normal). Houdini itself winds clockwise; this choice is open.
import type { Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

/** One quad of side 1 on the XZ plane, centred at the origin, facing +Y. 4 points, 4 vertices, 1 primitive. */
export function quadFixture(): Geometry {
  return geometryFromArrays({
    points: [
      [-0.5, 0, -0.5],
      [-0.5, 0, 0.5],
      [0.5, 0, 0.5],
      [0.5, 0, -0.5],
    ],
    polygons: [[0, 1, 2, 3]],
  });
}

/**
 * A unit cube (side 1) centred at the origin: 8 shared points, 6 quads, 24 vertices,
 * each face facing outward. Point i is at (±0.5, ±0.5, ±0.5) with the sign of x, y, z
 * taken from bits 0, 1, 2 of i (bit set = +0.5). Faces in order: -Z, +Z, -X, +X, -Y, +Y.
 */
export function cubeFixture(): Geometry {
  const points: number[][] = [];
  for (let i = 0; i < 8; i++) points.push([i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5]);
  return geometryFromArrays({
    points,
    polygons: [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
    ],
  });
}

/** `n` points along +X at x = 0, 1, …, n-1 (y = z = 0) and no primitives. n < 0 counts as 0. */
export function linePointsFixture(n: number): Geometry {
  const count = Math.max(0, Math.floor(n));
  const points: number[][] = [];
  for (let i = 0; i < count; i++) points.push([i, 0, 0]);
  return geometryFromArrays({ points });
}

/**
 * A grid of `rows × cols` points spanning 1 × 1 on the XZ plane, centred at the
 * origin, with (rows-1) × (cols-1) quads facing +Y. Point index = row * cols + col;
 * columns run along +X, rows along +Z. A side of 1 point sits at coordinate 0;
 * fewer than 2 rows or columns gives points but no quads.
 */
export function gridFixture(rows: number, cols: number): Geometry {
  const rowCount = Math.max(0, Math.floor(rows));
  const colCount = Math.max(0, Math.floor(cols));
  const points: number[][] = [];
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) points.push([gridCoordinate(c, colCount), 0, gridCoordinate(r, rowCount)]);
  }
  const polygons: number[][] = [];
  for (let r = 0; r + 1 < rowCount; r++) {
    for (let c = 0; c + 1 < colCount; c++) {
      const p00 = r * colCount + c;
      const p10 = p00 + colCount;
      polygons.push([p00, p10, p10 + 1, p00 + 1]);
    }
  }
  return geometryFromArrays({ points, polygons });
}

function gridCoordinate(index: number, count: number): number {
  return count > 1 ? -0.5 + index / (count - 1) : 0;
}

/** The fixtures by name, for a menu (the Test Geometry node). */
export const FIXTURE_NAMES = ["quad", "cube", "line", "grid"] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

/** A fixture by name with default sizes: line of 5 points, grid of 3 × 3 points. */
export function fixtureByName(name: FixtureName): Geometry {
  switch (name) {
    case "quad":
      return quadFixture();
    case "cube":
      return cubeFixture();
    case "line":
      return linePointsFixture(5);
    case "grid":
      return gridFixture(3, 3);
  }
}

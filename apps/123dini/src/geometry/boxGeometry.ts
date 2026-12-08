// A box of six quads with shared corners between two opposite corners (Box, Bound).
import type { Geometry } from "./geometry.js";
import { polygonGeometry } from "./polygonGeometry.js";

/** Faces as corner indices; corner i has the sign of x, y, z from bits 0, 1, 2 (set = max). Counter-clockwise from outside. */
const FACES: readonly (readonly number[])[] = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
];

/** 8 points from `min` to `max`, 6 quads facing outward. */
export function boxGeometry(min: readonly [number, number, number], max: readonly [number, number, number]): Geometry {
  const positions = new Float32Array(24);
  for (let corner = 0; corner < 8; corner++) {
    positions[corner * 3] = corner & 1 ? max[0] : min[0];
    positions[corner * 3 + 1] = corner & 2 ? max[1] : min[1];
    positions[corner * 3 + 2] = corner & 4 ? max[2] : min[2];
  }
  return polygonGeometry(positions, new Int32Array(FACES.flat()), new Int32Array([0, 4, 8, 12, 16, 20, 24]));
}

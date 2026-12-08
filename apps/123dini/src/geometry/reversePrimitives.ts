// Reversing primitives: the vertex order of the chosen primitives runs the other
// way, so a polygon faces the other side and a polyline starts at its old end. The
// vertices move with their attributes and groups; points are untouched.
import type { Geometry } from "./geometry.js";
import { gatherTable } from "./gatherRows.js";

/**
 * A new geometry with the primitives `mask` selects (all when absent) reversed. A
 * closed polygon keeps its first vertex: a b c d becomes a d c b. An open polyline is
 * turned end for end: a b c becomes c b a. Nothing selected: the input itself.
 * // houdini-check: that a closed polygon keeps its first vertex.
 */
export function reversePrimitives(geometry: Geometry, mask?: Uint8Array): Geometry {
  const { primStart, vertexPoint, primClosed } = geometry;
  const sources = new Int32Array(geometry.vertices.count);
  for (let v = 0; v < sources.length; v++) sources[v] = v;
  let changed = false;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (mask !== undefined && mask[prim] === 0) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end - start < 2) continue;
    changed = true;
    if (primClosed[prim] === 1) {
      for (let k = 1; k < end - start; k++) sources[start + k] = end - k;
    } else {
      for (let k = 0; k < end - start; k++) sources[start + k] = end - 1 - k;
    }
  }
  if (!changed) return geometry;
  const reordered = new Int32Array(sources.length);
  for (let v = 0; v < sources.length; v++) reordered[v] = vertexPoint[sources[v] as number] as number;
  return { ...geometry, vertices: gatherTable(geometry.vertices, sources), vertexPoint: reordered };
}

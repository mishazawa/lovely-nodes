// Readers of the topology (vertexPoint, primStart) and the derived indexes the
// snippet runtime needs. The derived ones are pure and computed in one pass; callers
// that need them per element compute them once and keep them.
import type { Geometry } from "./geometry.js";

/** How many vertices (corners) primitive `prim` has. */
export function primVertexCount(geometry: Geometry, prim: number): number {
  return (geometry.primStart[prim + 1] as number) - (geometry.primStart[prim] as number);
}

/** The index of primitive `prim`'s first vertex (its 0th corner), or -1 if it has none. */
export function primFirstVertex(geometry: Geometry, prim: number): number {
  return primVertexCount(geometry, prim) > 0 ? (geometry.primStart[prim] as number) : -1;
}

/** The point of corner `corner` of primitive `prim`. */
export function primVertexPoint(geometry: Geometry, prim: number, corner: number): number {
  return geometry.vertexPoint[(geometry.primStart[prim] as number) + corner] as number;
}

/** Per vertex, the primitive that owns it. */
export function vertexPrimitiveIndex(geometry: Geometry): Int32Array {
  const { primStart } = geometry;
  const result = new Int32Array(geometry.vertexPoint.length);
  for (let prim = 0; prim + 1 < primStart.length; prim++) {
    const end = primStart[prim + 1] as number;
    for (let v = primStart[prim] as number; v < end; v++) result[v] = prim;
  }
  return result;
}

/** Per point, the lowest-numbered vertex wired to it, or -1 if no vertex refers to it. */
export function pointFirstVertexIndex(geometry: Geometry): Int32Array {
  const { vertexPoint } = geometry;
  const result = new Int32Array(geometry.points.count).fill(-1);
  for (let v = vertexPoint.length - 1; v >= 0; v--) result[vertexPoint[v] as number] = v;
  return result;
}

/** Per point, the primitive of its first vertex (see `pointFirstVertexIndex`), or -1. */
export function pointPrimitiveIndex(geometry: Geometry): Int32Array {
  const firstVertex = pointFirstVertexIndex(geometry);
  const vertexPrimitive = vertexPrimitiveIndex(geometry);
  const result = new Int32Array(firstVertex.length);
  for (let point = 0; point < firstVertex.length; point++) {
    const v = firstVertex[point] as number;
    result[point] = v < 0 ? -1 : (vertexPrimitive[v] as number);
  }
  return result;
}

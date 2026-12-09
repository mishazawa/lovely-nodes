// Adding primitives and vertices: a new geometry with more primitives, and
// vertices appended to the end of new or existing primitives. Vertices stay
// contiguous per primitive (primStart), so a vertex added to an existing
// primitive renumbers every vertex after it; their attributes and groups move
// with them. Points and detail are shared with the input.
import type { Geometry } from "./geometry.js";
import { gatherTable, keepRowsAndAdd } from "./gatherRows.js";

/**
 * A new geometry with `primitiveCount` new primitives after the existing ones
 * (every attribute's default, no group; closed polygons unless `closed[i]` of the
 * i-th new one is 0), and one new vertex per entry of
 * `vertexPrims` / `vertexPoints`: wired to point `vertexPoints[i]`, added after
 * the last vertex of primitive `vertexPrims[i]` (old or new), in the order given.
 * New vertices have every vertex attribute's default and no group. With nothing
 * to add the input itself comes back. Throws on a primitive or point that does
 * not exist, or lists of different lengths: those are programming errors.
 */
export function appendPrimitives(
  geometry: Geometry,
  primitiveCount: number,
  vertexPrims: ArrayLike<number>,
  vertexPoints: ArrayLike<number>,
  closed?: ArrayLike<number>,
): Geometry {
  if (vertexPrims.length !== vertexPoints.length) {
    throw new Error(`appendPrimitives: ${vertexPrims.length} primitives for ${vertexPoints.length} points`);
  }
  const added = vertexPrims.length;
  if (primitiveCount === 0 && added === 0) return geometry;
  const oldPrims = geometry.primitives.count;
  const prims = oldPrims + primitiveCount;
  const oldVertices = geometry.vertices.count;

  // Vertices per primitive in the result, then the new primStart.
  const counts = new Int32Array(prims);
  for (let prim = 0; prim < oldPrims; prim++) {
    counts[prim] = (geometry.primStart[prim + 1] as number) - (geometry.primStart[prim] as number);
  }
  for (let i = 0; i < added; i++) {
    const prim = vertexPrims[i] as number;
    const point = vertexPoints[i] as number;
    if (!Number.isInteger(prim) || prim < 0 || prim >= prims) throw new Error(`appendPrimitives: no primitive ${prim}`);
    if (!Number.isInteger(point) || point < 0 || point >= geometry.points.count) throw new Error(`appendPrimitives: no point ${point}`);
    counts[prim] = (counts[prim] as number) + 1;
  }
  const primStart = new Int32Array(prims + 1);
  let primClosed = geometry.primClosed;
  if (primitiveCount > 0) {
    primClosed = new Uint8Array(prims);
    primClosed.set(geometry.primClosed);
    for (let i = 0; i < primitiveCount; i++) primClosed[oldPrims + i] = closed === undefined || closed[i] !== 0 ? 1 : 0;
  }
  for (let prim = 0; prim < prims; prim++) primStart[prim + 1] = (primStart[prim] as number) + (counts[prim] as number);

  // Old vertices keep their order within their primitive; new ones follow.
  const sources = new Int32Array(oldVertices + added).fill(-1);
  const vertexPoint = new Int32Array(oldVertices + added);
  const next = primStart.slice(0, prims);
  for (let prim = 0; prim < oldPrims; prim++) {
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
      const at = next[prim] as number;
      sources[at] = v;
      vertexPoint[at] = geometry.vertexPoint[v] as number;
      next[prim] = at + 1;
    }
  }
  for (let i = 0; i < added; i++) {
    const prim = vertexPrims[i] as number;
    const at = next[prim] as number;
    vertexPoint[at] = vertexPoints[i] as number;
    next[prim] = at + 1;
  }

  return {
    ...geometry,
    vertices: added === 0 ? geometry.vertices : gatherTable(geometry.vertices, sources),
    primitives: primitiveCount === 0 ? geometry.primitives : gatherTable(geometry.primitives, keepRowsAndAdd(oldPrims, primitiveCount)),
    vertexPoint: added === 0 ? geometry.vertexPoint : vertexPoint,
    primStart,
    primClosed,
  };
}

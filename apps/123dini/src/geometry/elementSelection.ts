// Which elements of every class an operation on a group touches. A node's Group is a
// pattern over points or primitives; operations such as Transform and Blast also
// need the vertices (and, for normals, the other class) that go with it.
import type { Geometry } from "./geometry.js";

/** One 0/1 byte per row of each table: 1 where the element is selected. */
export type ElementSelection = {
  readonly points: Uint8Array;
  readonly vertices: Uint8Array;
  readonly primitives: Uint8Array;
};

/**
 * From selected points: the vertices that refer to them, and the primitives whose
 * every vertex does (a primitive with no vertices is not selected).
 */
export function selectionFromPoints(geometry: Geometry, points: Uint8Array): ElementSelection {
  const { vertexPoint, primStart } = geometry;
  const vertices = new Uint8Array(geometry.vertices.count);
  for (let v = 0; v < vertices.length; v++) vertices[v] = points[vertexPoint[v] as number] === 1 ? 1 : 0;
  const primitives = new Uint8Array(geometry.primitives.count);
  for (let prim = 0; prim < primitives.length; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    let all = end > start ? 1 : 0;
    for (let v = start; v < end && all === 1; v++) if (vertices[v] !== 1) all = 0;
    primitives[prim] = all;
  }
  return { points, vertices, primitives };
}

/** From selected primitives: their vertices, and the points those vertices refer to. */
export function selectionFromPrimitives(geometry: Geometry, primitives: Uint8Array): ElementSelection {
  const { vertexPoint, primStart } = geometry;
  const vertices = new Uint8Array(geometry.vertices.count);
  const points = new Uint8Array(geometry.points.count);
  for (let prim = 0; prim < primitives.length; prim++) {
    if (primitives[prim] !== 1) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      vertices[v] = 1;
      points[vertexPoint[v] as number] = 1;
    }
  }
  return { points, vertices, primitives };
}

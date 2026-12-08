// Renumbering points or primitives (Sort): rows moved to a new order, topology and
// edge groups following them.
import { remapEdgeGroups } from "./edges.js";
import { gatherTable } from "./gatherRows.js";
import type { Geometry } from "./geometry.js";

/** `geometry` with its points in `order` (new point i is old point `order[i]`, a permutation). */
export function reorderPoints(geometry: Geometry, order: Int32Array): Geometry {
  const newOf = new Int32Array(order.length);
  for (let i = 0; i < order.length; i++) newOf[order[i] as number] = i;
  const vertexPoint = new Int32Array(geometry.vertexPoint.length);
  for (let v = 0; v < vertexPoint.length; v++) vertexPoint[v] = newOf[geometry.vertexPoint[v] as number] as number;
  return { ...geometry, points: gatherTable(geometry.points, order), vertexPoint, edgeGroups: remapEdgeGroups(geometry.edgeGroups, newOf) };
}

/** `geometry` with its primitives in `order` (new primitive i is old `order[i]`), each keeping its vertices. */
export function reorderPrimitives(geometry: Geometry, order: Int32Array): Geometry {
  const vertexSources: number[] = [];
  const primStart = new Int32Array(order.length + 1);
  const primClosed = new Uint8Array(order.length);
  for (let i = 0; i < order.length; i++) {
    const prim = order[i] as number;
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) vertexSources.push(v);
    primStart[i + 1] = vertexSources.length;
    primClosed[i] = geometry.primClosed[prim] as number;
  }
  const sources = Int32Array.from(vertexSources);
  const vertexPoint = new Int32Array(sources.length);
  for (let v = 0; v < sources.length; v++) vertexPoint[v] = geometry.vertexPoint[sources[v] as number] as number;
  return {
    ...geometry,
    vertices: gatherTable(geometry.vertices, sources),
    primitives: gatherTable(geometry.primitives, order),
    vertexPoint,
    primStart,
    primClosed,
  };
}

/** The permutation that sorts `keys` ascending, ties by index. */
export function sortOrder(keys: ArrayLike<number>): Int32Array {
  const order = Array.from({ length: keys.length }, (_, i) => i);
  order.sort((a, b) => (keys[a] as number) - (keys[b] as number) || a - b);
  return Int32Array.from(order);
}

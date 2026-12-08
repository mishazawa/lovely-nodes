// Half-edges (SideFX `vex/halfedges`). A half-edge is numbered by the linear
// vertex it starts at: half-edge h goes from vertex h to the next corner of the
// same polygon (the last corner to the first). In a closed polygon every vertex
// starts one; a polygon of one corner has a half-edge from its point to itself.
// In an open polyline (ADR 0014) the last vertex starts none: n corners make
// n - 1 half-edges, the first has no previous and the last no next.
//
// Half-edges joining the same two points, in either direction, are equivalent:
// together they are one edge of the mesh. The index below groups them once; the
// readers are pure functions over the geometry and the index.
import type { Geometry } from "./geometry.js";
import { vertexPrimitiveIndex } from "./topology.js";

export type HalfEdgeIndex = {
  /** Per vertex, its primitive. */
  readonly vertexPrimitive: Int32Array;
  /** Per vertex, 1 if it starts a half-edge (all but the last vertex of an open polyline). */
  readonly starts: Uint8Array;
  /** Per half-edge, the next equivalent one in ascending order, wrapping round; itself when it is alone. -1 for a vertex that starts none. */
  readonly nextEquivalent: Int32Array;
  /** Per half-edge, the lowest-numbered half-edge equivalent to it (itself included): the edge's primary. */
  readonly primary: Int32Array;
  /** Per half-edge, how many half-edges are equivalent to it, itself included. */
  readonly equivalentCount: Int32Array;
};

/** Whether `hedge` names a half-edge of `geometry`. */
export function isHalfEdge(geometry: Geometry, index: HalfEdgeIndex, hedge: number): boolean {
  return Number.isInteger(hedge) && hedge >= 0 && hedge < geometry.vertexPoint.length && index.starts[hedge] === 1;
}

/** The half-edge after `hedge` in its polygon, or -1 if `hedge` is not one or ends an open polyline. */
export function hedgeNext(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  if (!isHalfEdge(geometry, index, hedge)) return -1;
  const prim = index.vertexPrimitive[hedge] as number;
  const next = hedge + 1 < (geometry.primStart[prim + 1] as number) ? hedge + 1 : (geometry.primStart[prim] as number);
  return index.starts[next] === 1 ? next : -1;
}

/** The half-edge before `hedge` in its polygon, or -1 if `hedge` is not one or starts an open polyline. */
export function hedgePrev(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  if (!isHalfEdge(geometry, index, hedge)) return -1;
  const prim = index.vertexPrimitive[hedge] as number;
  if (hedge > (geometry.primStart[prim] as number)) return hedge - 1;
  return geometry.primClosed[prim] === 1 ? (geometry.primStart[prim + 1] as number) - 1 : -1;
}

/** The vertex `hedge` ends at, or -1. */
export function hedgeDstVertex(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  if (!isHalfEdge(geometry, index, hedge)) return -1;
  const prim = index.vertexPrimitive[hedge] as number;
  return hedge + 1 < (geometry.primStart[prim + 1] as number) ? hedge + 1 : (geometry.primStart[prim] as number);
}

/** The point `hedge` starts from, or -1. */
export function hedgeSrcPoint(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  return isHalfEdge(geometry, index, hedge) ? (geometry.vertexPoint[hedge] as number) : -1;
}

/** The point `hedge` ends at, or -1. */
export function hedgeDstPoint(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  const dst = hedgeDstVertex(geometry, index, hedge);
  return dst < 0 ? -1 : (geometry.vertexPoint[dst] as number);
}

/** Groups the half-edges of `geometry` by the pair of points they join. */
export function halfEdgeIndex(geometry: Geometry): HalfEdgeIndex {
  const count = geometry.vertexPoint.length;
  const vertexPrimitive = vertexPrimitiveIndex(geometry);
  const starts = new Uint8Array(count).fill(1);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const end = geometry.primStart[prim + 1] as number;
    if (geometry.primClosed[prim] === 0 && end > (geometry.primStart[prim] as number)) starts[end - 1] = 0;
  }
  const index: HalfEdgeIndex = {
    vertexPrimitive,
    starts,
    nextEquivalent: new Int32Array(count).fill(-1),
    primary: new Int32Array(count).fill(-1),
    equivalentCount: new Int32Array(count),
  };
  const low = new Int32Array(count);
  const high = new Int32Array(count);
  const order: number[] = [];
  for (let h = 0; h < count; h++) {
    if (starts[h] === 0) continue;
    const a = geometry.vertexPoint[h] as number;
    const b = hedgeDstPoint(geometry, index, h);
    low[h] = a < b ? a : b;
    high[h] = a < b ? b : a;
    order.push(h);
  }
  const edges = order.length;
  order.sort((x, y) => (low[x] as number) - (low[y] as number) || (high[x] as number) - (high[y] as number) || x - y);
  let runStart = 0;
  while (runStart < edges) {
    const first = order[runStart] as number;
    let runEnd = runStart + 1;
    while (runEnd < edges && low[order[runEnd] as number] === low[first] && high[order[runEnd] as number] === high[first]) {
      runEnd++;
    }
    for (let k = runStart; k < runEnd; k++) {
      const h = order[k] as number;
      index.nextEquivalent[h] = order[k + 1 < runEnd ? k + 1 : runStart] as number;
      index.primary[h] = first;
      index.equivalentCount[h] = runEnd - runStart;
    }
    runStart = runEnd;
  }
  return index;
}

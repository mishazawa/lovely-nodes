// Half-edges (SideFX `vex/halfedges`). A half-edge is numbered by the linear
// vertex it starts at: half-edge h goes from vertex h to the next corner of the
// same polygon (the last corner to the first). Every primitive is a closed
// polygon, so every vertex starts one; a polygon of one corner has a half-edge
// from its point to itself.
//
// Half-edges joining the same two points, in either direction, are equivalent:
// together they are one edge of the mesh. The index below groups them once; the
// readers are pure functions over the geometry and the index.
import type { Geometry } from "./geometry.js";
import { vertexPrimitiveIndex } from "./topology.js";

export type HalfEdgeIndex = {
  /** Per half-edge (vertex), its primitive. */
  readonly vertexPrimitive: Int32Array;
  /** Per half-edge, the next equivalent one in ascending order, wrapping round; itself when it is alone. */
  readonly nextEquivalent: Int32Array;
  /** Per half-edge, the lowest-numbered half-edge equivalent to it (itself included): the edge's primary. */
  readonly primary: Int32Array;
  /** Per half-edge, how many half-edges are equivalent to it, itself included. */
  readonly equivalentCount: Int32Array;
};

/** Whether `hedge` names a half-edge of `geometry`. */
export function isHalfEdge(geometry: Geometry, hedge: number): boolean {
  return Number.isInteger(hedge) && hedge >= 0 && hedge < geometry.vertexPoint.length;
}

/** The half-edge after `hedge` in its polygon, or -1 if `hedge` is not one. */
export function hedgeNext(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  if (!isHalfEdge(geometry, hedge)) return -1;
  const prim = index.vertexPrimitive[hedge] as number;
  return hedge + 1 < (geometry.primStart[prim + 1] as number) ? hedge + 1 : (geometry.primStart[prim] as number);
}

/** The half-edge before `hedge` in its polygon, or -1 if `hedge` is not one. */
export function hedgePrev(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  if (!isHalfEdge(geometry, hedge)) return -1;
  const prim = index.vertexPrimitive[hedge] as number;
  return hedge > (geometry.primStart[prim] as number) ? hedge - 1 : (geometry.primStart[prim + 1] as number) - 1;
}

/** The vertex `hedge` ends at (the start of the next half-edge), or -1. */
export function hedgeDstVertex(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  return hedgeNext(geometry, index, hedge);
}

/** The point `hedge` starts from, or -1. */
export function hedgeSrcPoint(geometry: Geometry, hedge: number): number {
  return isHalfEdge(geometry, hedge) ? (geometry.vertexPoint[hedge] as number) : -1;
}

/** The point `hedge` ends at, or -1. */
export function hedgeDstPoint(geometry: Geometry, index: HalfEdgeIndex, hedge: number): number {
  const dst = hedgeNext(geometry, index, hedge);
  return dst < 0 ? -1 : (geometry.vertexPoint[dst] as number);
}

/** Groups the half-edges of `geometry` by the pair of points they join. */
export function halfEdgeIndex(geometry: Geometry): HalfEdgeIndex {
  const count = geometry.vertexPoint.length;
  const vertexPrimitive = vertexPrimitiveIndex(geometry);
  const index: HalfEdgeIndex = {
    vertexPrimitive,
    nextEquivalent: new Int32Array(count),
    primary: new Int32Array(count),
    equivalentCount: new Int32Array(count),
  };
  const low = new Int32Array(count);
  const high = new Int32Array(count);
  for (let h = 0; h < count; h++) {
    const a = geometry.vertexPoint[h] as number;
    const b = hedgeDstPoint(geometry, index, h);
    low[h] = a < b ? a : b;
    high[h] = a < b ? b : a;
  }
  const order: number[] = new Array<number>(count);
  for (let h = 0; h < count; h++) order[h] = h;
  order.sort((x, y) => (low[x] as number) - (low[y] as number) || (high[x] as number) - (high[y] as number) || x - y);
  let runStart = 0;
  while (runStart < count) {
    const first = order[runStart] as number;
    let runEnd = runStart + 1;
    while (runEnd < count && low[order[runEnd] as number] === low[first] && high[order[runEnd] as number] === high[first]) {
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

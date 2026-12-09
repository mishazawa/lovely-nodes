// Run-time helpers of the half-edge functions (functions-hedge.ts), SideFX
// `vex/halfedges`. A half-edge is a linear vertex number: it starts at that
// vertex and ends at the next corner of the same polygon (geometry/halfEdges.ts);
// the last vertex of an open polyline starts none.
// houdini-check: that the last vertex of an open polyline starts no half-edge, and
// that `hedge_next` / `hedge_prev` give -1 at its ends.
// The index is built once per run and input (runtime-topology.ts). A missing
// input or a number that is not a half-edge gives -1 (0 for the yes/no queries).
import {
  hedgeDstPoint,
  hedgeDstVertex,
  hedgeNext,
  hedgePrev,
  hedgeSrcPoint,
  isHalfEdge,
  listItems,
  type Geometry,
  type HalfEdgeIndex,
} from "../geometry/index.js";
import { halfEdges, inputTopology, pointVertices, type TopologyCache } from "./runtime-topology.js";

/** The geometry and half-edge index of an input, if `hedge` is one of its half-edges. */
function withHedge(cache: TopologyCache, input: number, hedge: number): { geometry: Geometry; index: HalfEdgeIndex } | undefined {
  const t = inputTopology(cache, input);
  if (t === undefined) return undefined;
  const index = halfEdges(t);
  return isHalfEdge(t.geometry, index, hedge) ? { geometry: t.geometry, index } : undefined;
}

/**
 * `int pointhedge(geo, srcpt)`: a half-edge starting at the point (the
 * lowest-numbered), or -1. `pointhedge(geo, srcpt, dstpt)`: one going from
 * `srcpt` to `dstpt` (the lowest-numbered), or -1.
 * // houdini-check: which half-edge is chosen when several qualify; that the direction matters;
 * // that the end point of an open polyline gives no half-edge from it.
 */
export function pointhedge(cache: TopologyCache, input: number, src: number, dst?: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !Number.isInteger(src) || src < 0 || src >= t.geometry.points.count) return -1;
  const index = halfEdges(t);
  const starts = listItems(pointVertices(t), src).filter((h) => index.starts[h] === 1);
  if (dst === undefined) return starts[0] ?? -1;
  for (const h of starts) if (hedgeDstPoint(t.geometry, index, h) === dst) return h;
  return -1;
}

/** `int primhedge(geo, primnum)`: a half-edge of the primitive (its first vertex's), or -1. */
export function primhedge(cache: TopologyCache, input: number, prim: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !Number.isInteger(prim) || prim < 0 || prim >= t.geometry.primitives.count) return -1;
  const first = t.geometry.primStart[prim] as number;
  return first < (t.geometry.primStart[prim + 1] as number) && halfEdges(t).starts[first] === 1 ? first : -1;
}

/** `int vertexhedge(geo, vertex)`: the half-edge starting at the vertex (the same number), or -1. */
export function vertexhedge(cache: TopologyCache, input: number, vertex: number): number {
  return withHedge(cache, input, vertex) === undefined ? -1 : vertex;
}

/** `int hedge_isvalid(geo, hedge)`: 1 if `hedge` is a half-edge of the input. */
export function hedge_isvalid(cache: TopologyCache, input: number, hedge: number): number {
  return withHedge(cache, input, hedge) === undefined ? 0 : 1;
}

export function hedge_next(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeNext(found.geometry, found.index, hedge);
}

export function hedge_prev(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgePrev(found.geometry, found.index, hedge);
}

export function hedge_srcvertex(cache: TopologyCache, input: number, hedge: number): number {
  return withHedge(cache, input, hedge) === undefined ? -1 : hedge;
}

export function hedge_dstvertex(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeDstVertex(found.geometry, found.index, hedge);
}

export function hedge_srcpoint(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeSrcPoint(found.geometry, found.index, hedge);
}

export function hedge_dstpoint(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeDstPoint(found.geometry, found.index, hedge);
}

/** `hedge_presrcpoint`: the point before the source, along the polygon (the source of the previous half-edge). */
export function hedge_presrcpoint(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeSrcPoint(found.geometry, found.index, hedgePrev(found.geometry, found.index, hedge));
}

/** `hedge_postdstpoint`: the point after the destination, along the polygon (the destination of the next half-edge). */
export function hedge_postdstpoint(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : hedgeDstPoint(found.geometry, found.index, hedgeNext(found.geometry, found.index, hedge));
}

export function hedge_prim(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : (found.index.vertexPrimitive[hedge] as number);
}

/** `hedge_nextequiv`: the next half-edge joining the same two points, in ascending order, wrapping; itself when alone. */
export function hedge_nextequiv(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : (found.index.nextEquivalent[hedge] as number);
}

/**
 * `hedge_equivcount`: how many half-edges join the same two points, this one
 * included; -1 for no half-edge.
 * // houdini-check: the value for an invalid half-edge.
 */
export function hedge_equivcount(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : (found.index.equivalentCount[hedge] as number);
}

/** `hedge_isequiv(geo, h1, h2)`: 1 if both are half-edges joining the same two points, in either direction. */
export function hedge_isequiv(cache: TopologyCache, input: number, a: number, b: number): number {
  const found = withHedge(cache, input, a);
  if (found === undefined || !isHalfEdge(found.geometry, found.index, b)) return 0;
  return found.index.primary[a] === found.index.primary[b] ? 1 : 0;
}

/**
 * `hedge_primary`: the primary half-edge of the edge `hedge` belongs to, the
 * lowest-numbered of its equivalents.
 * // houdini-check: Houdini picks the primary its own way; scenes relying on which one it is may differ.
 */
export function hedge_primary(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found === undefined ? -1 : (found.index.primary[hedge] as number);
}

export function hedge_isprimary(cache: TopologyCache, input: number, hedge: number): number {
  const found = withHedge(cache, input, hedge);
  return found !== undefined && found.index.primary[hedge] === hedge ? 1 : 0;
}

// Edges and edge groups (ADR 0015). An edge is an unordered pair of points joined by
// some primitive: consecutive corners of a polygon (round the end when closed) or of
// a polyline. Edge groups are pairs of point numbers kept on the geometry; this file
// lists the geometry's edges, builds and remaps those pairs, and writes a pattern for
// them (`p0-1 p3-7`).
import type { EdgeGroupMap, Geometry } from "./geometry.js";

/** The geometry's edges, flattened `a0 b0 a1 b1 …` with a < b, sorted, each once. Shared: never write into it. */
export function geometryEdges(geometry: Geometry): Int32Array {
  const cached = EDGES.get(geometry);
  if (cached !== undefined) return cached;
  const { primStart, vertexPoint, primClosed } = geometry;
  // At most one pair per vertex.
  const pairs = new Int32Array(vertexPoint.length * 2);
  let n = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const last = primClosed[prim] === 1 && end - start > 2 ? end : end - 1;
    for (let v = start; v < last; v++) {
      pairs[n++] = vertexPoint[v] as number;
      pairs[n++] = vertexPoint[v + 1 < end ? v + 1 : start] as number;
    }
  }
  const edges = normalizePairs(pairs.subarray(0, n));
  EDGES.set(geometry, edges);
  return edges;
}

const EDGES = new WeakMap<Geometry, Int32Array>();

/**
 * Pairs made into the stored form: each with a < b, sorted, without repeats or pairs of
 * one point. A counting sort on a, then each a's few b sorted in place: linear in the
 * pairs, typed arrays only.
 */
export function normalizePairs(pairs: ArrayLike<number>): Int32Array {
  const { start, partners } = pairRuns(pairs);
  const out = new Int32Array(partners.length * 2);
  for (let low = 0; low + 1 < start.length; low++) {
    for (let i = start[low] as number; i < (start[low + 1] as number); i++) {
      out[i * 2] = low;
      out[i * 2 + 1] = partners[i] as number;
    }
  }
  return out;
}

/**
 * The stored form of `normalizePairs`, grouped by the lower point: point `a`'s
 * partners `b > a`, sorted, each once, are `partners[start[a] .. start[a + 1] - 1]`.
 * For a caller that walks the pairs once and needs no flat list.
 */
export type PairRuns = { readonly start: Int32Array; readonly partners: Int32Array };

/** `pairs` (flattened `a0 b0 a1 b1 …`, any order) grouped by their lower point, as `PairRuns`. */
export function pairRuns(pairs: ArrayLike<number>): PairRuns {
  // One array type in the loops below, so they stay fast on a million edges.
  return typedPairRuns(pairs instanceof Int32Array ? pairs : Int32Array.from(pairs));
}

function typedPairRuns(pairs: Int32Array): PairRuns {
  const count = Math.floor(pairs.length / 2);
  let maxPoint = -1;
  for (let i = 0; i < count * 2; i++) {
    const p = pairs[i] as number;
    if (p > maxPoint) maxPoint = p;
  }
  if (maxPoint < 0) return { start: new Int32Array(1), partners: new Int32Array(0) };
  // Per low point, how many pairs start there; then where its run begins.
  const start = new Int32Array(maxPoint + 2);
  for (let i = 0; i < count; i++) {
    const a = pairs[i * 2] as number;
    const b = pairs[i * 2 + 1] as number;
    if (a === b || a < 0 || b < 0) continue;
    const low = a < b ? a : b;
    start[low + 1] = (start[low + 1] as number) + 1;
  }
  for (let p = 0; p <= maxPoint; p++) start[p + 1] = (start[p + 1] as number) + (start[p] as number);
  const highs = new Int32Array(start[maxPoint + 1] as number);
  const fill = start.slice(0, maxPoint + 1);
  for (let i = 0; i < count; i++) {
    const a = pairs[i * 2] as number;
    const b = pairs[i * 2 + 1] as number;
    if (a === b || a < 0 || b < 0) continue;
    const low = a < b ? a : b;
    highs[fill[low] as number] = a < b ? b : a;
    fill[low] = (fill[low] as number) + 1;
  }
  // Sort each run (insertion sort: runs are a handful long), drop repeats and move the
  // kept values left, so `highs[start[low] .. start[low + 1] - 1]` are low's distinct
  // partners. `start[low]` is rewritten only after the run that begins there is read.
  let kept = 0;
  for (let low = 0; low <= maxPoint; low++) {
    const from = start[low] as number;
    const to = start[low + 1] as number;
    for (let i = from + 1; i < to; i++) {
      const value = highs[i] as number;
      let j = i - 1;
      while (j >= from && (highs[j] as number) > value) {
        highs[j + 1] = highs[j] as number;
        j--;
      }
      highs[j + 1] = value;
    }
    start[low] = kept;
    for (let i = from; i < to; i++) {
      // Sorted, so a repeat equals the value kept last.
      if (i > from && highs[i] === highs[kept - 1]) continue;
      highs[kept++] = highs[i] as number;
    }
  }
  start[maxPoint + 1] = kept;
  return { start, partners: highs.subarray(0, kept) };
}

/** A lookup from a pair (either order) to its index in `edges`, -1 when it is not there. */
export function edgeLookup(edges: Int32Array): (a: number, b: number) => number {
  const index = new Map<string, number>();
  for (let e = 0; e * 2 < edges.length; e++) index.set(`${edges[e * 2]},${edges[e * 2 + 1]}`, e);
  return (a, b) => index.get(a < b ? `${a},${b}` : `${b},${a}`) ?? -1;
}

/** The pairs of `edges` whose byte in `mask` is 1. */
export function maskedPairs(edges: Int32Array, mask: Uint8Array): Int32Array {
  const out: number[] = [];
  for (let e = 0; e < mask.length; e++) if (mask[e] === 1) out.push(edges[e * 2] as number, edges[e * 2 + 1] as number);
  return Int32Array.from(out);
}

/** The geometry with the edge group `name` set to `pairs` (normalized). */
export function withEdgeGroup(geometry: Geometry, name: string, pairs: ArrayLike<number>): Geometry {
  return { ...geometry, edgeGroups: new Map(geometry.edgeGroups).set(name, normalizePairs(pairs)) };
}

/**
 * Edge groups with every point renumbered by `pointMap` (old number → new, -1 for a
 * point that is gone). A pair losing a point, or whose points become one, is dropped.
 */
export function remapEdgeGroups(groups: EdgeGroupMap, pointMap: Int32Array): EdgeGroupMap {
  if (groups.size === 0) return groups;
  const out = new Map<string, Int32Array>();
  for (const [name, pairs] of groups) {
    const mapped: number[] = [];
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const a = pointMap[pairs[i] as number] ?? -1;
      const b = pointMap[pairs[i + 1] as number] ?? -1;
      if (a >= 0 && b >= 0) mapped.push(a, b);
    }
    out.set(name, normalizePairs(mapped));
  }
  return out;
}

/** Edge groups with every point number moved up by `offset`. */
export function offsetEdgeGroups(groups: EdgeGroupMap, offset: number): EdgeGroupMap {
  if (offset === 0 || groups.size === 0) return groups;
  const out = new Map<string, Int32Array>();
  for (const [name, pairs] of groups) out.set(name, pairs.map((point) => point + offset));
  return out;
}

/** Several geometries' edge groups as one, each moved up by its geometry's first point number. */
export function mergeEdgeGroups(parts: readonly { readonly groups: EdgeGroupMap; readonly offset: number }[]): EdgeGroupMap {
  const collected = new Map<string, number[]>();
  for (const part of parts) {
    for (const [name, pairs] of part.groups) {
      let list = collected.get(name);
      if (list === undefined) {
        list = [];
        collected.set(name, list);
      }
      for (const point of pairs) list.push(point + part.offset);
    }
  }
  const out = new Map<string, Int32Array>();
  for (const [name, list] of collected) out.set(name, normalizePairs(list));
  return out;
}

/** A pattern naming exactly these pairs: `p0-1 p3-7`. */
export function edgesPattern(pairs: ArrayLike<number>): string {
  const normal = normalizePairs(pairs);
  const parts: string[] = [];
  for (let i = 0; i + 1 < normal.length; i += 2) parts.push(`p${normal[i]}-${normal[i + 1]}`);
  return parts.join(" ");
}

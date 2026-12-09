// Per-point lists derived from the topology: the vertices wired to each point, the
// primitives that use it, and the points it shares an edge with. Each is built in
// one pass over the vertices, as CSR (one offset array, one item array), so a
// caller that needs them per element builds them once and keeps them.
import type { Geometry } from "./geometry.js";
import { vertexPrimitiveIndex } from "./topology.js";

/** A list per element, CSR style: element i's items are `items[start[i]] .. items[start[i+1]-1]`. */
export type ElementLists = {
  /** Length = elements + 1. */
  readonly start: Int32Array;
  readonly items: Int32Array;
};

/** How many items element `i` has; 0 out of range. */
export function listLength(lists: ElementLists, i: number): number {
  if (!Number.isInteger(i) || i < 0 || i + 1 >= lists.start.length) return 0;
  return (lists.start[i + 1] as number) - (lists.start[i] as number);
}

/** The items of element `i` as a new array; empty out of range. */
export function listItems(lists: ElementLists, i: number): number[] {
  const length = listLength(lists, i);
  const first = length > 0 ? (lists.start[i] as number) : 0;
  const result: number[] = new Array<number>(length);
  for (let k = 0; k < length; k++) result[k] = lists.items[first + k] as number;
  return result;
}

/** Item `k` of element `i`, or -1 if either is out of range. */
export function listItem(lists: ElementLists, i: number, k: number): number {
  if (!Number.isInteger(k) || k < 0 || k >= listLength(lists, i)) return -1;
  return lists.items[(lists.start[i] as number) + k] as number;
}

/** Per point, the vertices wired to it, in ascending order. */
export function pointVertexLists(geometry: Geometry): ElementLists {
  const { vertexPoint } = geometry;
  const pointCount = geometry.points.count;
  const start = new Int32Array(pointCount + 1);
  for (let v = 0; v < vertexPoint.length; v++) {
    const i = (vertexPoint[v] as number) + 1;
    start[i] = (start[i] as number) + 1;
  }
  for (let p = 0; p < pointCount; p++) start[p + 1] = (start[p + 1] as number) + (start[p] as number);
  const fill = start.slice(0, pointCount);
  const items = new Int32Array(vertexPoint.length);
  for (let v = 0; v < vertexPoint.length; v++) {
    const p = vertexPoint[v] as number;
    items[fill[p] as number] = v;
    fill[p] = (fill[p] as number) + 1;
  }
  return { start, items };
}

/**
 * Per point, the primitives with a vertex wired to it, each once, in ascending
 * order. A primitive's vertices are contiguous and primitives are in vertex
 * order, so a point's vertices in ascending order give its primitives in
 * ascending order too; only repeats need dropping.
 */
export function pointPrimitiveLists(
  geometry: Geometry,
  vertexLists: ElementLists = pointVertexLists(geometry),
  vertexPrimitive: Int32Array = vertexPrimitiveIndex(geometry),
): ElementLists {
  const pointCount = geometry.points.count;
  const start = new Int32Array(pointCount + 1);
  const items = new Int32Array(vertexLists.items.length);
  let n = 0;
  for (let p = 0; p < pointCount; p++) {
    start[p] = n;
    const end = vertexLists.start[p + 1] as number;
    for (let k = vertexLists.start[p] as number; k < end; k++) {
      const prim = vertexPrimitive[vertexLists.items[k] as number] as number;
      if (n === (start[p] as number) || items[n - 1] !== prim) items[n++] = prim;
    }
  }
  start[pointCount] = n;
  return { start, items: items.slice(0, n) };
}

/**
 * Per point, the other points it shares an edge with (an edge joins two
 * consecutive corners of a polygon, the last to the first unless it is an open
 * polyline), each once, in
 * ascending order. A point is not its own neighbour, even on a polygon that
 * repeats it.
 */
export function pointNeighbourLists(geometry: Geometry): ElementLists {
  const { vertexPoint, primStart, primClosed } = geometry;
  const pointCount = geometry.points.count;
  // Every edge in both directions: from[e] → to[e].
  const from: number[] = [];
  const to: number[] = [];
  for (let prim = 0; prim + 1 < primStart.length; prim++) {
    const first = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const last = primClosed[prim] === 1 ? end : end - 1;
    for (let v = first; v < last; v++) {
      const a = vertexPoint[v] as number;
      const b = vertexPoint[v + 1 < end ? v + 1 : first] as number;
      if (a === b) continue;
      from.push(a, b);
      to.push(b, a);
    }
  }
  const rawStart = new Int32Array(pointCount + 1);
  for (let e = 0; e < from.length; e++) {
    const i = (from[e] as number) + 1;
    rawStart[i] = (rawStart[i] as number) + 1;
  }
  for (let p = 0; p < pointCount; p++) rawStart[p + 1] = (rawStart[p + 1] as number) + (rawStart[p] as number);
  const fill = rawStart.slice(0, pointCount);
  const raw = new Int32Array(from.length);
  for (let e = 0; e < from.length; e++) {
    const p = from[e] as number;
    raw[fill[p] as number] = to[e] as number;
    fill[p] = (fill[p] as number) + 1;
  }
  const start = new Int32Array(pointCount + 1);
  const items = new Int32Array(raw.length);
  let n = 0;
  for (let p = 0; p < pointCount; p++) {
    start[p] = n;
    const segment = raw.subarray(rawStart[p] as number, rawStart[p + 1] as number).sort();
    for (let k = 0; k < segment.length; k++) {
      const q = segment[k] as number;
      if (n === (start[p] as number) || items[n - 1] !== q) items[n++] = q;
    }
  }
  start[pointCount] = n;
  return { start, items: items.slice(0, n) };
}

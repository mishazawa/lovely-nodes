// Triangles of closed polygons by ear clipping, so concave polygons fill right.
// The polygon is projected onto the plane of its Newell normal (the axis the
// normal leans on most is dropped), then ears are cut one by one: a corner whose
// turn agrees with the winding and whose triangle holds no other corner. A
// polygon with no ear to cut (self-intersecting, or degenerate) is finished as a
// fan from where the clipping stopped, so every polygon of n corners gives n - 2
// triangles. Triangles keep the polygon's winding. Open polylines give none.
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";

/** Triangles as linear vertex numbers, three per triangle, with the primitive each came from. */
export type Triangulation = {
  /** Three vertex numbers per triangle, in the polygon's winding. */
  readonly vertices: Int32Array;
  /** Per triangle, its primitive. */
  readonly primitives: Int32Array;
};

/** The triangles of every closed polygon of three or more corners, primitive by primitive. */
export function triangulate(geometry: Geometry): Triangulation {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  let count = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const corners = (primStart[prim + 1] as number) - (primStart[prim] as number);
    if (primClosed[prim] === 1 && corners >= 3) count += corners - 2;
  }
  const vertices = new Int32Array(count * 3);
  const primitives = new Int32Array(count);
  let at = 0;
  const corners: number[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 0 || end - start < 3) continue;
    corners.length = 0;
    triangulatePolygon(p, vertexPoint, start, end, corners);
    for (let i = 0; i < corners.length; i++) vertices[at * 3 + i] = corners[i] as number;
    const made = corners.length / 3;
    for (let t = 0; t < made; t++) primitives[at + t] = prim;
    at += made;
  }
  return { vertices, primitives };
}

/**
 * Appends to `out` the triangles of the polygon of vertices `start .. end - 1`
 * (positions `p`, `xyz` per point), three vertex numbers each: `end - start - 2`
 * triangles for three or more corners, none otherwise.
 */
export function triangulatePolygon(p: Float32Array, vertexPoint: Int32Array, start: number, end: number, out: number[]): void {
  const n = end - start;
  if (n < 3) return;
  if (n === 3) {
    out.push(start, start + 1, start + 2);
    return;
  }
  const [nx, ny, nz] = polygonNormal(p, vertexPoint, start, end);
  // Plane coordinates (u, v) in which the polygon winds counter-clockwise.
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  let uAxis: number;
  let vAxis: number;
  let flip: number;
  if (az >= ax && az >= ay) {
    uAxis = 0;
    vAxis = 1;
    flip = nz < 0 ? -1 : 1;
  } else if (ax >= ay) {
    uAxis = 1;
    vAxis = 2;
    flip = nx < 0 ? -1 : 1;
  } else {
    uAxis = 2;
    vAxis = 0;
    flip = ny < 0 ? -1 : 1;
  }
  const { u, v, prev, next } = scratchFor(n);
  for (let i = 0; i < n; i++) {
    const point = (vertexPoint[start + i] as number) * 3;
    u[i] = p[point + uAxis] as number;
    v[i] = (p[point + vAxis] as number) * flip;
  }
  if (n === 4 && convexQuad(u, v)) {
    // The ear clipping's own result for a convex quad, without the bookkeeping.
    out.push(start + 3, start, start + 1, start + 3, start + 1, start + 2);
    return;
  }

  for (let i = 0; i < n; i++) {
    prev[i] = (i + n - 1) % n;
    next[i] = (i + 1) % n;
  }
  let remaining = n;
  let current = 0;
  let sinceLastEar = 0;
  while (remaining > 3) {
    const a = prev[current] as number;
    const c = next[current] as number;
    if (isEar(u, v, prev, next, a, current, c) || sinceLastEar >= remaining) {
      out.push(start + a, start + current, start + c);
      next[a] = c;
      prev[c] = a;
      remaining--;
      sinceLastEar = 0;
      current = c;
    } else {
      sinceLastEar++;
      current = c;
    }
  }
  out.push(start + (prev[current] as number), start + current, start + (next[current] as number));
}

/**
 * Working arrays for one polygon, reused between polygons (a million quads would
 * otherwise allocate four arrays each); grown when a polygon has more corners. Only
 * entries `0 .. n - 1` are used, each written before it is read.
 */
let scratch = { u: new Float64Array(16), v: new Float64Array(16), prev: new Int32Array(16), next: new Int32Array(16) };

function scratchFor(n: number): typeof scratch {
  if (scratch.u.length < n) {
    const size = Math.max(n, scratch.u.length * 2);
    scratch = { u: new Float64Array(size), v: new Float64Array(size), prev: new Int32Array(size), next: new Int32Array(size) };
  }
  return scratch;
}

/** Whether the quad 0-1-2-3 in (u, v) turns counter-clockwise at every corner, with no two corners in one place. */
function convexQuad(u: Float64Array, v: Float64Array): boolean {
  for (let i = 0; i < 4; i++) {
    if (turn(u, v, (i + 3) % 4, i, (i + 1) % 4) <= 0) return false;
  }
  return true;
}

/** Twice the signed area of triangle (a, b, c): positive when it turns counter-clockwise. */
function turn(u: Float64Array, v: Float64Array, a: number, b: number, c: number): number {
  return ((u[b] as number) - (u[a] as number)) * ((v[c] as number) - (v[a] as number)) - ((v[b] as number) - (v[a] as number)) * ((u[c] as number) - (u[a] as number));
}

/** Whether corner `b` (between `a` and `c`) is convex and its triangle holds no other remaining corner. */
function isEar(u: Float64Array, v: Float64Array, prev: Int32Array, next: Int32Array, a: number, b: number, c: number): boolean {
  if (turn(u, v, a, b, c) <= 0) return false;
  for (let k = next[c] as number; k !== a; k = next[k] as number) {
    if (samePlace(u, v, k, a) || samePlace(u, v, k, b) || samePlace(u, v, k, c)) continue;
    // A reflex corner on or inside the triangle blocks the ear.
    if (turn(u, v, prev[k] as number, k, next[k] as number) > 0) continue;
    if (turn(u, v, a, b, k) >= 0 && turn(u, v, b, c, k) >= 0 && turn(u, v, c, a, k) >= 0) return false;
  }
  return true;
}

function samePlace(u: Float64Array, v: Float64Array, i: number, j: number): boolean {
  return u[i] === u[j] && v[i] === v[j];
}

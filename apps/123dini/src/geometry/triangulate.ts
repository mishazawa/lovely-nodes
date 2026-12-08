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
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 0 || end - start < 3) continue;
    let nx = 0, ny = 0, nz = 0;
    if (end - start > 3) [nx, ny, nz] = polygonNormal(p, vertexPoint, start, end);
    const next = triangulateFacing(p, vertexPoint, start, end, nx, ny, nz, vertices, at * 3) / 3;
    for (let t = at; t < next; t++) primitives[t] = prim;
    at = next;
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
  let nx = 0, ny = 0, nz = 0;
  if (n > 3) [nx, ny, nz] = polygonNormal(p, vertexPoint, start, end);
  const corners = cornersFor(n);
  const written = triangulateFacing(p, vertexPoint, start, end, nx, ny, nz, corners, 0);
  for (let i = 0; i < written; i++) out.push(corners[i] as number);
}

/**
 * `triangulatePolygon` with the polygon's normal (`polygonNormal`; unused for a
 * triangle) already known, for a caller that needs the normal too and should not
 * compute it twice. Writes the `(end - start - 2) * 3` vertex numbers into `out`
 * from index `at` (`out` must have room) and returns the index after the last.
 */
export function triangulateFacing(
  p: Float32Array,
  vertexPoint: Int32Array,
  start: number,
  end: number,
  nx: number,
  ny: number,
  nz: number,
  out: Int32Array,
  at: number,
): number {
  const n = end - start;
  if (n < 3) return at;
  if (n === 3) {
    out[at] = start;
    out[at + 1] = start + 1;
    out[at + 2] = start + 2;
    return at + 3;
  }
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
    out[at] = start + 3;
    out[at + 1] = start;
    out[at + 2] = start + 1;
    out[at + 3] = start + 3;
    out[at + 4] = start + 1;
    out[at + 5] = start + 2;
    return at + 6;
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
      out[at++] = start + a;
      out[at++] = start + current;
      out[at++] = start + c;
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
  out[at++] = start + (prev[current] as number);
  out[at++] = start + current;
  out[at++] = start + (next[current] as number);
  return at;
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

/** `triangulatePolygon`'s corners before they are appended, reused between polygons and grown as needed. */
let cornerScratch = new Int32Array(48);

function cornersFor(n: number): Int32Array {
  const needed = (n - 2) * 3;
  if (cornerScratch.length < needed) cornerScratch = new Int32Array(Math.max(needed, cornerScratch.length * 2));
  return cornerScratch;
}

/** Whether the quad 0-1-2-3 in (u, v) turns counter-clockwise at every corner, with no two corners in one place. */
function convexQuad(u: Float64Array, v: Float64Array): boolean {
  // Unrolled: this runs once per quad, a million times on a large grid.
  const u0 = u[0] as number, v0 = v[0] as number;
  const u1 = u[1] as number, v1 = v[1] as number;
  const u2 = u[2] as number, v2 = v[2] as number;
  const u3 = u[3] as number, v3 = v[3] as number;
  return turnOf(u3, v3, u0, v0, u1, v1) > 0 && turnOf(u0, v0, u1, v1, u2, v2) > 0 && turnOf(u1, v1, u2, v2, u3, v3) > 0 && turnOf(u2, v2, u3, v3, u0, v0) > 0;
}

/** `turn` on coordinates already read. */
function turnOf(ua: number, va: number, ub: number, vb: number, uc: number, vc: number): number {
  return (ub - ua) * (vc - va) - (vb - va) * (uc - ua);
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

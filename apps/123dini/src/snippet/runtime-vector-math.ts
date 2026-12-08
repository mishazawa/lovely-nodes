// Run-time helpers of the vector functions of the library (functions-vector.ts).
// Pure; vectors and matrices are small arrays (row-major), as everywhere in the runtime.
import { clampi } from "./runtime-vector.js";

type Vec = readonly number[];

/** Sum of the products of matching components. */
export function dot(a: Vec, b: Vec): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] as number) * (b[i] as number);
  return sum;
}

/** Squared length. */
export function vlength2(a: Vec): number {
  return dot(a, a);
}

/** Length. */
export function vlength(a: Vec): number {
  return Math.sqrt(dot(a, a));
}

/** Squared distance between two points. */
export function vdistance2(a: Vec, b: Vec): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] as number) - (b[i] as number);
    sum += d * d;
  }
  return sum;
}

/** Distance between two points. */
export function vdistance(a: Vec, b: Vec): number {
  return Math.sqrt(vdistance2(a, b));
}

/** `a` scaled to length 1; a zero vector stays zero. */
export function normalize(a: Vec): number[] {
  const length = vlength(a);
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = length === 0 ? 0 : (a[i] as number) / length;
  return out;
}

/** Cross product of two 3-vectors. */
export function cross(a: Vec, b: Vec): number[] {
  const [ax, ay, az] = [a[0] as number, a[1] as number, a[2] as number];
  const [bx, by, bz] = [b[0] as number, b[1] as number, b[2] as number];
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

/** Component `i` of a vector; an index out of range is clamped, as `v[i]` is. */
export function getcomp(a: Vec, i: number): number {
  return a[clampi(i, a.length)] as number;
}

/** Element (row, col) of an n×n matrix; indexes out of range are clamped. */
export function getcompm(m: Vec, row: number, col: number, n: number): number {
  return m[clampi(row, n) * n + clampi(col, n)] as number;
}

/** `setcomp(v, value, i)`: a copy of `a` with component `i` set; an index out of range is clamped, as in `getcomp`. */
export function setcomp(a: Vec, value: number, i: number): number[] {
  const out = a.slice();
  out[clampi(i, a.length)] = value;
  return out;
}

/** `setcomp(m, value, row, col)` of an n×n matrix: a copy with that element set; indexes out of range are clamped. */
export function setcompm(m: Vec, value: number, row: number, col: number, n: number): number[] {
  const out = m.slice();
  out[clampi(row, n) * n + clampi(col, n)] = value;
  return out;
}

/** The smallest component. */
export function compmin(a: Vec): number {
  let out = a[0] as number;
  for (let i = 1; i < a.length; i++) out = Math.min(out, a[i] as number);
  return out;
}

/** The largest component. */
export function compmax(a: Vec): number {
  let out = a[0] as number;
  for (let i = 1; i < a.length; i++) out = Math.max(out, a[i] as number);
  return out;
}

/** The sum of the components. */
export function compsum(a: Vec): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] as number;
  return sum;
}

/** The mean of the components. */
export function compavg(a: Vec): number {
  return compsum(a) / a.length;
}

/** `dir` mirrored about the plane of normal `n` (taken as given, not normalized): dir - 2·dot(dir, n)·n. */
export function reflect(dir: Vec, n: Vec): number[] {
  const k = 2 * dot(dir, n);
  const out = new Array<number>(dir.length);
  for (let i = 0; i < dir.length; i++) out[i] = (dir[i] as number) - k * (n[i] as number);
  return out;
}

/**
 * `dir` bent through a surface of normal `n` by the index ratio `ior` (Snell's
 * law, as GLSL's `refract`); total internal reflection gives the zero vector.
 * // houdini-check: normalization of the inputs and the total internal reflection result.
 */
export function refract(dir: Vec, n: Vec, ior: number): number[] {
  const cosi = dot(n, dir);
  const k = 1 - ior * ior * (1 - cosi * cosi);
  const out = new Array<number>(dir.length).fill(0);
  if (k < 0) return out;
  const s = ior * cosi + Math.sqrt(k);
  for (let i = 0; i < dir.length; i++) out[i] = ior * (dir[i] as number) - s * (n[i] as number);
  return out;
}

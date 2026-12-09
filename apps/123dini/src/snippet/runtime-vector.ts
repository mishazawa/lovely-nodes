// Run-time helpers for vectors and matrices (small JS arrays, row-major, row
// vectors: v' = v * M). Pure: every operation returns a new array, so values can
// be shared freely between variables (value semantics without copies).
import { formatG } from "./format.js";
import { fmod } from "./runtime-scalar.js";

type Vec = readonly number[];

/** Pads a shorter vector to a longer one: {0,0,0,1} (ADR 0002). */
const PAD = [0, 0, 0, 1] as const;

function map1(a: Vec, f: (x: number) => number): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number);
  return out;
}

function map2(a: Vec, b: Vec, f: (x: number, y: number) => number): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number, b[i] as number);
  return out;
}

/** `i` clamped to `0 .. size-1` (out-of-range vector and matrix indexes). */
export function clampi(i: number, size: number): number {
  return i < 0 ? 0 : i >= size ? size - 1 : i;
}

/** A vector or matrix as text: `{1,2,3}`. */
export function vtoa(a: Vec): string {
  return `{${a.map(formatG).join(",")}}`;
}

// ── Component-wise, same sizes (vectors and matrices alike) ──────────────────

export const add = (a: Vec, b: Vec): number[] => map2(a, b, (x, y) => x + y);
export const sub = (a: Vec, b: Vec): number[] => map2(a, b, (x, y) => x - y);
export const mul = (a: Vec, b: Vec): number[] => map2(a, b, (x, y) => x * y);
export const div = (a: Vec, b: Vec): number[] => map2(a, b, (x, y) => x / y);
export const mod = (a: Vec, b: Vec): number[] => map2(a, b, fmod);
export const neg = (a: Vec): number[] => map1(a, (x) => -x);

// ── Aggregate with scalar, both orders ──────────────────────────────────────

export const adds = (a: Vec, s: number): number[] => map1(a, (x) => x + s);
export const subs = (a: Vec, s: number): number[] => map1(a, (x) => x - s);
export const muls = (a: Vec, s: number): number[] => map1(a, (x) => x * s);
export const divs = (a: Vec, s: number): number[] => map1(a, (x) => x / s);
export const mods = (a: Vec, s: number): number[] => map1(a, (x) => fmod(x, s));
export const sadd = (s: number, a: Vec): number[] => map1(a, (x) => s + x);
export const ssub = (s: number, a: Vec): number[] => map1(a, (x) => s - x);
export const smul = (s: number, a: Vec): number[] => map1(a, (x) => s * x);
export const sdiv = (s: number, a: Vec): number[] => map1(a, (x) => s / x);
export const smod = (s: number, a: Vec): number[] => map1(a, (x) => fmod(s, x));

/** 1 if every component is equal, else 0. */
export function eq(a: Vec, b: Vec): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return 0;
  return 1;
}

// ── Matrices (row-major, row vectors: v' = v * M) ──────────────────────────

/** n×n matrix product. */
export function matmul(a: Vec, b: Vec, n: number): number[] {
  const out = new Array<number>(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < n; k++) sum += (a[i * n + k] as number) * (b[k * n + j] as number);
      out[i * n + j] = sum;
    }
  }
  return out;
}

/** Row vector of size n times an n×n matrix. */
export function vecmat(v: Vec, m: Vec, n: number): number[] {
  const out = new Array<number>(n);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (v[i] as number) * (m[i * n + j] as number);
    out[j] = sum;
  }
  return out;
}

/** A vector (a point, w = 1) times a 4×4 matrix; no division by w. */
export function vec3mat4(v: Vec, m: Vec): number[] {
  const x = v[0] as number;
  const y = v[1] as number;
  const z = v[2] as number;
  const out = new Array<number>(3);
  for (let j = 0; j < 3; j++) {
    out[j] = x * (m[j] as number) + y * (m[4 + j] as number) + z * (m[8 + j] as number) + (m[12 + j] as number);
  }
  return out;
}

// ── Construction and conversion ─────────────────────────────────────────────

/** n copies of s. */
export function splat(s: number, n: number): number[] {
  return new Array<number>(n).fill(s);
}

/** An n×n matrix with s on the diagonal. */
export function diag(s: number, n: number): number[] {
  const out = new Array<number>(n * n).fill(0);
  for (let i = 0; i < n; i++) out[i * n + i] = s;
  return out;
}

/** A vector of size n: truncated, or padded with {0,0,0,1}. */
export function resize(v: Vec, n: number): number[] {
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) out[i] = i < v.length ? (v[i] as number) : PAD[i] ?? 0;
  return out;
}

/** An n×n matrix from an m×m one: the upper-left block, padded with the identity. */
export function mresize(a: Vec, from: number, to: number): number[] {
  const out = diag(1, to);
  const n = Math.min(from, to);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i * to + j] = a[i * from + j] as number;
  return out;
}

/** A copy of `a` with component k set to v. */
export function setc(a: Vec, k: number, v: number): number[] {
  const out = a.slice();
  out[k] = v;
  return out;
}

/** `width` components of `a` from k (a matrix row). */
export function part(a: Vec, k: number, width: number): number[] {
  return a.slice(k, k + width);
}

/** A copy of `a` with the components from k replaced by `v`. */
export function setpart(a: Vec, k: number, v: Vec): number[] {
  const out = a.slice();
  for (let i = 0; i < v.length; i++) out[k + i] = v[i] as number;
  return out;
}

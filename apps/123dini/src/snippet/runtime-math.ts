// Run-time helpers of the math functions of the library (functions-math.ts).
// Pure; scalars are JS numbers, vectors small arrays, as everywhere in the runtime.

/**
 * `fit`: `value` taken from the range omin … omax to the range nmin … nmax, and
 * kept inside the new range when it is outside the old one. An old range of zero
 * width gives the middle of the new one.
 * // houdini-check: the zero-width range.
 */
export function fit(value: number, omin: number, omax: number, nmin: number, nmax: number): number {
  const width = omax - omin;
  if (width === 0) return (nmin + nmax) * 0.5;
  const t = (value - omin) / width;
  if (t <= 0) return nmin;
  if (t >= 1) return nmax;
  return nmin + (nmax - nmin) * t;
}

/** `fit` of vectors: each component on its own. */
export function fitv(
  value: readonly number[],
  omin: readonly number[],
  omax: readonly number[],
  nmin: readonly number[],
  nmax: readonly number[],
): number[] {
  const out = new Array<number>(value.length);
  for (let i = 0; i < value.length; i++) {
    out[i] = fit(value[i] as number, omin[i] as number, omax[i] as number, nmin[i] as number, nmax[i] as number);
  }
  return out;
}

// ── Component by component ──────────────────────────────────────────────────
// A vector overload of a scalar function calls one of these with the scalar
// function (`h.each1(v, Math.floor)`). Every vector has the first one's size.

type Vec = readonly number[];
type Scalar1 = (x: number) => number;
type Scalar2 = (x: number, y: number) => number;
type Scalar3 = (x: number, y: number, z: number) => number;

/** `f` of each component. */
export function each1(a: Vec, f: Scalar1): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number);
  return out;
}

/** `f` of each pair of components. */
export function each2(a: Vec, b: Vec, f: Scalar2): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number, b[i] as number);
  return out;
}

/** `f` of each triple of components. */
export function each3(a: Vec, b: Vec, c: Vec, f: Scalar3): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number, b[i] as number, c[i] as number);
  return out;
}

/** `f` of each component and the scalar `s`. */
export function eachs(a: Vec, s: number, f: Scalar2): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = f(a[i] as number, s);
  return out;
}

// ── Ranges ──────────────────────────────────────────────────────────────────

/** `fit01`: 0 … 1 to nmin … nmax, value kept inside. */
export const fit01 = (value: number, nmin: number, nmax: number): number => fit(value, 0, 1, nmin, nmax);

/** `fit10`: 1 … 0 to nmin … nmax, value kept inside. */
export const fit10 = (value: number, nmin: number, nmax: number): number => fit(value, 1, 0, nmin, nmax);

/** `fit11`: -1 … 1 to nmin … nmax, value kept inside. */
export const fit11 = (value: number, nmin: number, nmax: number): number => fit(value, -1, 1, nmin, nmax);

/**
 * `efit`: `fit` without keeping the value inside the new range. An old range of
 * zero width gives the middle of the new one, as `fit`.
 * // houdini-check: the zero-width range.
 */
export function efit(value: number, omin: number, omax: number, nmin: number, nmax: number): number {
  const width = omax - omin;
  if (width === 0) return (nmin + nmax) * 0.5;
  return nmin + (nmax - nmin) * ((value - omin) / width);
}

/** `efit` of vectors: each component on its own. */
export function efitv(value: Vec, omin: Vec, omax: Vec, nmin: Vec, nmax: Vec): number[] {
  const out = new Array<number>(value.length);
  for (let i = 0; i < value.length; i++) {
    out[i] = efit(value[i] as number, omin[i] as number, omax[i] as number, nmin[i] as number, nmax[i] as number);
  }
  return out;
}

/** `value` kept inside lo … hi; below lo wins when lo > hi. // houdini-check: lo > hi. */
export function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/** `clamp` of a vector between two floats. */
export function clampvs(value: Vec, lo: number, hi: number): number[] {
  const out = new Array<number>(value.length);
  for (let i = 0; i < value.length; i++) out[i] = clamp(value[i] as number, lo, hi);
  return out;
}

/** Component-wise minimum of vectors of one size. */
export function vmin(...vectors: Vec[]): number[] {
  const out = (vectors[0] ?? []).slice();
  for (let v = 1; v < vectors.length; v++) {
    const other = vectors[v] as Vec;
    for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i] as number, other[i] as number);
  }
  return out;
}

/** Component-wise maximum of vectors of one size. */
export function vmax(...vectors: Vec[]): number[] {
  const out = (vectors[0] ?? []).slice();
  for (let v = 1; v < vectors.length; v++) {
    const other = vectors[v] as Vec;
    for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i] as number, other[i] as number);
  }
  return out;
}

// ── Interpolation and choice ────────────────────────────────────────────────

/** `a` at t = 0, `b` at t = 1, extrapolated outside. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** `lerp` of vectors by one float. */
export function lerpvs(a: Vec, b: Vec, t: number): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) out[i] = lerp(a[i] as number, b[i] as number, t);
  return out;
}

/**
 * `smooth(lo, hi, value, rolloff)`: 0 at or below lo, 1 at or above hi, the
 * Hermite curve 3t² - 2t³ between, raised to `rolloff` (above 1 it starts more
 * slowly, below 1 more quickly). A range of zero width is a step at lo.
 * // houdini-check: how rolloff shapes the curve, and the zero-width range.
 */
export function smooth(lo: number, hi: number, value: number, rolloff = 1): number {
  if (hi === lo) return value < lo ? 0 : 1;
  const t = clamp((value - lo) / (hi - lo), 0, 1);
  const s = t * t * (3 - 2 * t);
  return rolloff === 1 ? s : Math.pow(s, rolloff);
}

/** `select(test, a, b)`: `a` when test is non-zero, else `b`; both already evaluated, as arguments are. */
export function select<T>(test: number, a: T, b: T): T {
  return test !== 0 ? a : b;
}

// ── Rounding ────────────────────────────────────────────────────────────────

/** Nearest whole number, halves away from zero (C's `round`). // houdini-check */
export function round(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

/** Nearest whole number, halves to the even one (C's `rint`). // houdini-check */
export function rint(x: number): number {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** The part above the floor: always 0 … 1, so `frac(-0.25)` is 0.75. // houdini-check */
export function frac(x: number): number {
  return x - Math.floor(x);
}

// ── Units and tests ─────────────────────────────────────────────────────────

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const degrees = (radians: number): number => (radians * 180) / Math.PI;
export const isnan = (x: number): number => (Number.isNaN(x) ? 1 : 0);
export const isfinite = (x: number): number => (Number.isFinite(x) ? 1 : 0);

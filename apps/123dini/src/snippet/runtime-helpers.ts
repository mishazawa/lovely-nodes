// The helpers generated code calls as `h.name(…)`: integer arithmetic with VEX's
// rules, vector and matrix operations on small arrays, conversions, printf. Pure
// functions except `printf`, which appends to the run's log. Vectors and matrices
// are never changed in place: every operation returns a new array, so values can
// be shared freely between variables (value semantics without copies).
import { formatG, formatPrintf } from "./format.js";
import { globMatch } from "./glob.js";
import { aget, aset, aslice, aslot, copy, fromfloats, fromrows, tofloats, torows } from "./runtime-arrays.js";
import { dget, dset } from "./runtime-dicts.js";
import { charAtByte, isAscii, sindex, sslice, utf8 } from "./runtime-utf8.js";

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

/** int division: truncates toward zero; division by zero gives 0. */
export function idiv(a: number, b: number): number {
  return b === 0 ? 0 : (a / b) | 0;
}

/** int remainder: sign of the right operand, as `vex/lang` documents for `%`; by zero gives 0. */
export function imod(a: number, b: number): number {
  if (b === 0) return 0;
  const r = (a % b) | 0;
  return r !== 0 && r < 0 !== b < 0 ? (r + b) | 0 : r;
}

/** What `loopLimit` throws; the runtime recognizes it by identity. */
export const LOOP_LIMIT_REACHED: Error = new Error("loop limit reached");

/** Called by generated loops when the run's loop budget is spent. */
export function loopLimit(): never {
  throw LOOP_LIMIT_REACHED;
}

/** float remainder: sign of the right operand (`a - b * floor(a / b)`); by zero gives 0. */
export function fmod(a: number, b: number): number {
  return b === 0 ? 0 : a - b * Math.floor(a / b);
}

/** float → int: truncates toward zero; NaN and infinities give 0. */
export function ftoi(x: number): number {
  return Math.trunc(x) | 0;
}

/** The leading integer of a string, as C's atoi; 0 if none. */
export function atoi(s: string): number {
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n | 0;
}

/** The leading float of a string, as C's atof; 0 if none. */
export function atof(s: string): number {
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

/** A float as text, as `%g` prints it. */
export function ftoa(x: number): string {
  return formatG(x);
}

/** A vector or matrix as text: `{1,2,3}`. */
export function vtoa(a: Vec): string {
  return `{${a.map(formatG).join(",")}}`;
}

/** Bytes of a string in UTF-8. */
export function strlen(s: string): number {
  let bytes = 0;
  if (isAscii(s)) return s.length;
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** `text ~= pattern`. */
export function match(text: string, pattern: string): number {
  return globMatch(pattern, text) ? 1 : 0;
}

export function printf(log: string[], format: string, args: readonly unknown[]): void {
  log.push(formatPrintf(format, args));
}

/** `i` clamped to `0 .. size-1` (out-of-range vector and matrix indexes). */
export function clampi(i: number, size: number): number {
  return i < 0 ? 0 : i >= size ? size - 1 : i;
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

/** Everything generated code reaches as `h`. */
export const HELPERS = {
  idiv,
  imod,
  fmod,
  ftoi,
  atoi,
  atof,
  ftoa,
  vtoa,
  strlen,
  match,
  printf,
  loopLimit,
  clampi,
  add,
  sub,
  mul,
  div,
  mod,
  neg,
  adds,
  subs,
  muls,
  divs,
  mods,
  sadd,
  ssub,
  smul,
  sdiv,
  smod,
  eq,
  matmul,
  vecmat,
  vec3mat4,
  splat,
  diag,
  resize,
  mresize,
  setc,
  part,
  setpart,
  copy,
  aget,
  aset,
  aslot,
  aslice,
  tofloats,
  fromfloats,
  torows,
  fromrows,
  dget,
  dset,
  utf8,
  charAtByte,
  sindex,
  sslice,
} as const;

export type Helpers = typeof HELPERS;

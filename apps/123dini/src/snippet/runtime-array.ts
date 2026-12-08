// Run-time helpers of the array functions (functions-array.ts; the language's own
// array helpers are in runtime-arrays.ts). Functions that change their array
// (`apush`, `aresize`, …) change it in place: the generated code passes the
// caller's own array and stores it back (ADR 0005, "By-reference parameters of
// library functions"). Functions that give an array give a new one, with dict
// elements copied (`copy`), so the result belongs to whoever stores it. Growth
// past MAX_ARRAY_LENGTH stops the run.
import { copy, zeroOfTag, type Tag } from "./runtime-arrays.js";
import { MAX_ARRAY_LENGTH, runLimit } from "./runtime-limits.js";

/** Stops the run when `a` would grow past MAX_ARRAY_LENGTH by `added` elements. */
function checkGrowth(a: readonly unknown[], added: number): void {
  if (a.length + added > MAX_ARRAY_LENGTH) runLimit(`an array would grow past ${MAX_ARRAY_LENGTH} elements`);
}

/** A value to store in an array: a dict is copied, so every element owns its own. */
function element(value: unknown): unknown {
  return value instanceof Map ? new Map(value) : value;
}

/** Whether two elements are equal: numbers and strings by value, vectors and matrices component by component. */
function same(x: unknown, y: unknown): boolean {
  if (Array.isArray(x) && Array.isArray(y)) {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  return x === y;
}

/** `push(a, v)`, `append(a, v)`: `v` added at the end. */
export function apush(a: unknown[], value: unknown): void {
  checkGrowth(a, 1);
  a.push(value);
}

/** `push(a, values[])`, `append(a, values[])`: every value added at the end (`values` is the caller's copy). */
export function aappend(a: unknown[], values: readonly unknown[]): void {
  checkGrowth(a, values.length);
  for (let i = 0; i < values.length; i++) a.push(values[i]);
}

/** The index `i` names in `a`: negative counts from the end; -1 when out of range. */
function existingIndex(a: readonly unknown[], i: number): number {
  const k = i < 0 ? i + a.length : i;
  return k >= 0 && k < a.length ? k : -1;
}

/** `removeindex(a, i)`: removes and gives element `i` (negative counts from the end); out of range changes nothing and gives the zero. */
export function aremoveindex(a: unknown[], i: number, tag: Tag): unknown {
  const k = existingIndex(a, i);
  if (k < 0) return zeroOfTag(tag);
  return a.splice(k, 1)[0];
}

/** `pop(a)`: removes and gives the last element; an empty array gives the zero. */
export function apop(a: unknown[], tag: Tag): unknown {
  return a.length === 0 ? zeroOfTag(tag) : a.pop();
}

/** `removevalue(a, v)`: removes the first element equal to `v`; 1 if there was one, else 0. */
export function aremovevalue(a: unknown[], value: unknown): number {
  for (let i = 0; i < a.length; i++) {
    if (same(a[i], value)) {
      a.splice(i, 1);
      return 1;
    }
  }
  return 0;
}

/**
 * The index `insert` puts `added` values at: negative counts from the end, still
 * negative is 0; past the end grows `a` with zeros up to it.
 */
function insertIndex(a: unknown[], i: number, added: number, tag: Tag): number {
  const k = i < 0 ? Math.max(0, i + a.length) : i;
  checkGrowth(a, Math.max(0, k - a.length) + added);
  while (a.length < k) a.push(zeroOfTag(tag));
  return k;
}

/** `insert(a, i, v)`. */
export function ainsert(a: unknown[], i: number, value: unknown, tag: Tag): void {
  a.splice(insertIndex(a, i, 1, tag), 0, value);
}

/** `insert(a, i, values[])` (`values` is the caller's copy). */
export function ainsertall(a: unknown[], i: number, values: readonly unknown[], tag: Tag): void {
  const k = insertIndex(a, i, values.length, tag);
  for (let j = 0; j < values.length; j++) a.splice(k + j, 0, values[j]);
}

/** `resize(a, n[, value])`: cut to `n`, or grown with `value` (each a copy) or the zero; a negative size is 0. */
export function aresize(a: unknown[], n: number, tag: Tag, value?: unknown): void {
  const size = Math.max(0, n);
  if (size > MAX_ARRAY_LENGTH) runLimit(`an array would grow past ${MAX_ARRAY_LENGTH} elements (resize to ${size})`);
  if (size <= a.length) {
    a.length = size;
    return;
  }
  while (a.length < size) a.push(value === undefined ? zeroOfTag(tag) : element(value));
}

/** `reverse(a)`: a new array. */
export function areverse<T>(a: readonly T[]): T[] {
  return copy(a.slice().reverse());
}

/** Ascending order of numbers or strings (strings by UTF-16 code units). */
function compare(x: unknown, y: unknown): number {
  const a = x as number | string;
  const b = y as number | string;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** `sort(a)`: a new array in ascending order (stable). */
export function asort<T>(a: readonly T[]): T[] {
  return a.slice().sort(compare);
}

/** `argsort(a)`: the indexes of `a` in the order that sorts it (stable). */
export function aargsort(a: readonly unknown[]): number[] {
  const indexes = a.map((_, i) => i);
  return indexes.sort((i, j) => compare(a[i], a[j]));
}

/** `reorder(a, indexes)`: `a[indexes[0]], a[indexes[1]], …`; an index out of range gives the zero (negative counts from the end). */
export function areorder(a: readonly unknown[], indexes: readonly number[], tag: Tag): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < indexes.length; i++) {
    const k = existingIndex(a, indexes[i] as number);
    out.push(k < 0 ? zeroOfTag(tag) : a[k]);
  }
  return copy(out);
}

/** `find(a, v[, start[, end]])`: the first index in `start .. end-1` (clamped to the array) holding `v`, or -1. */
export function afind(a: readonly unknown[], value: unknown, start: number, end: number): number {
  const from = Math.max(0, start);
  const to = Math.min(a.length, end);
  for (let i = from; i < to; i++) if (same(a[i], value)) return i;
  return -1;
}

/** `isvalidindex(a, i)`: 1 when `0 <= i < len(a)`. */
export function avalid(a: readonly unknown[], i: number): number {
  return i >= 0 && i < a.length ? 1 : 0;
}

/** `sum(a)` of ints, 32-bit; 0 when empty. */
export function asumi(a: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total = (total + (a[i] as number)) | 0;
  return total;
}

/** `sum(a)` of floats; 0 when empty. */
export function asumf(a: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] as number;
  return total;
}

/** `sum(a)` of vectors of `n` components, component by component; zeros when empty. */
export function asumv(a: readonly (readonly number[])[], n: number): number[] {
  const total = new Array<number>(n).fill(0);
  for (let i = 0; i < a.length; i++) {
    const v = a[i] as readonly number[];
    for (let c = 0; c < n; c++) total[c] = (total[c] as number) + (v[c] as number);
  }
  return total;
}

/** `avg(a)` of floats; 0 when empty. */
export function aavgf(a: readonly number[]): number {
  return a.length === 0 ? 0 : asumf(a) / a.length;
}

/** `avg(a)` of vectors, component by component; zeros when empty. */
export function aavgv(a: readonly (readonly number[])[], n: number): number[] {
  const total = asumv(a, n);
  if (a.length === 0) return total;
  for (let c = 0; c < n; c++) total[c] = (total[c] as number) / a.length;
  return total;
}

/** `min(a)` (`sign` 1) or `max(a)` (`sign` -1) of numbers or strings; the zero when empty. */
export function aextreme(a: readonly unknown[], sign: number, tag: Tag): unknown {
  if (a.length === 0) return zeroOfTag(tag);
  let best = a[0];
  for (let i = 1; i < a.length; i++) if (compare(a[i], best) * sign < 0) best = a[i];
  return best;
}

/** `min(a)` (`sign` 1) or `max(a)` (`sign` -1) of vectors of `n` components, component by component; zeros when empty. */
export function aextremev(a: readonly (readonly number[])[], sign: number, n: number): number[] {
  if (a.length === 0) return new Array<number>(n).fill(0);
  const best = (a[0] as readonly number[]).slice(0, n);
  for (let i = 1; i < a.length; i++) {
    const v = a[i] as readonly number[];
    for (let c = 0; c < n; c++) if (((v[c] as number) - (best[c] as number)) * sign < 0) best[c] = v[c] as number;
  }
  return best;
}

// Run-time helpers for arrays (SideFX `vex/arrays`). Arrays are plain JS arrays
// with value semantics: each variable owns its array, element writes change it in
// place, and every store into another variable or a dict copies it (`copy`).
// Elements that are vectors, matrices or strings are immutable, so a shallow copy
// is a full one; dict elements are copied one level deeper (see `copy`).
//
// A `tag` names a type as `typeName` writes it (`int`, `vector`, `string`,
// `dict`, `float[]`), or a struct's default factory: helpers make that type's zero from it when an index is out
// of range or an array grows.

import { MAX_ARRAY_LENGTH, runLimit } from "./runtime-limits.js";

/** A type tag, or for structs the function making the default value. */
export type Tag = string | (() => unknown);

/** The zero of the type `tag` names: 0, "", zeros, an empty dict or array, a struct's default. Always a new value. */
export function zeroOfTag(tag: Tag): unknown {
  if (typeof tag === "function") return tag();
  switch (tag) {
    case "int":
    case "float":
      return 0;
    case "string":
      return "";
    case "vector2":
      return [0, 0];
    case "vector":
      return [0, 0, 0];
    case "vector4":
      return [0, 0, 0, 0];
    case "matrix2":
      return [0, 0, 0, 0];
    case "matrix3":
      return new Array<number>(9).fill(0);
    case "matrix":
      return new Array<number>(16).fill(0);
    case "dict":
      return new Map<string, unknown>();
    default:
      if (tag.endsWith("[]")) return [];
      throw new Error(`zeroOfTag: unknown type ${tag}`);
  }
}

/**
 * A copy of an array, dict or struct value, as deep as needed: dicts and structs
 * in an array are copied (its vector elements are immutable and shared); a
 * struct's arrays, dicts and structs are copied. A dict's entries are shared:
 * stored values are never changed in place (reading one into a variable copies it).
 */
export function copy<T>(value: T): T {
  if (Array.isArray(value)) {
    const out = value.slice();
    for (let i = 0; i < out.length; i++) {
      const element: unknown = out[i];
      if (element instanceof Map) out[i] = new Map(element);
      else if (isStruct(element)) out[i] = copy(element);
    }
    return out as T;
  }
  if (value instanceof Map) return new Map(value) as T;
  if (isStruct(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const member: unknown = value[key];
      out[key] = typeof member === "object" && member !== null ? copy(member) : member;
    }
    return out as T;
  }
  return value;
}

/** A struct value: a plain object (not an array or a Map). */
function isStruct(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Map);
}

/** `a[i]`: negative counts from the end; out of range gives the zero of `tag`. */
export function aget(a: readonly unknown[], i: number, tag: Tag): unknown {
  const k = i < 0 ? i + a.length : i;
  return k >= 0 && k < a.length ? a[k] : zeroOfTag(tag);
}

/**
 * The index `a[i] = …` writes, after growing `a` to hold it (new elements are the
 * zero of `tag`); -1 for a negative index before the start, which writes nothing.
 */
function writableIndex(a: unknown[], i: number, tag: Tag): number {
  const k = i < 0 ? i + a.length : i;
  if (k < 0) return -1;
  if (k >= MAX_ARRAY_LENGTH) runLimit(`an array would grow past ${MAX_ARRAY_LENGTH} elements (a write to index ${k})`);
  for (let j = a.length; j < k; j++) a.push(zeroOfTag(tag));
  return k;
}

/** `a[i] = v` in place: past the end grows the array; a negative index before the start is ignored. */
export function aset(a: unknown[], i: number, v: unknown, tag: Tag): void {
  const k = writableIndex(a, i, tag);
  if (k >= 0) a[k] = v;
}

/**
 * The container at `a[i]`, to be changed in place (`a[i]["key"] = …` on an array
 * of dicts): grows the array like `aset`; before the start, a throwaway zero.
 */
export function aslot(a: unknown[], i: number, tag: Tag): unknown {
  const k = writableIndex(a, i, tag);
  if (k < 0) return zeroOfTag(tag);
  if (k === a.length) a.push(zeroOfTag(tag));
  return a[k];
}

/**
 * The indexes a Python-style slice `[start:end:step]` selects from `length`
 * items. Missing parts are null; negative bounds count from the end; bounds
 * clamp to the ends. A step of 0 selects nothing.
 */
export function sliceIndexes(length: number, start: number | null, end: number | null, step: number | null): number[] {
  const s = step ?? 1;
  const out: number[] = [];
  if (s === 0) return out;
  const bound = (x: number, low: number, high: number): number => {
    const k = x < 0 ? x + length : x;
    return k < low ? low : k > high ? high : k;
  };
  if (s > 0) {
    const from = start === null ? 0 : bound(start, 0, length);
    const to = end === null ? length : bound(end, 0, length);
    for (let i = from; i < to; i += s) out.push(i);
  } else {
    const from = start === null ? length - 1 : bound(start, -1, length - 1);
    const to = end === null ? -1 : bound(end, -1, length - 1);
    for (let i = from; i > to; i += s) out.push(i);
  }
  return out;
}

/** `a[start:end:step]`: a new array (elements shared: the caller copies dict elements if it keeps them). */
export function aslice<T>(a: readonly T[], start: number | null, end: number | null, step: number | null): T[] {
  // JS `slice` counts negative bounds from the end and clamps, as Python does for step 1.
  if (step === null || step === 1) return a.slice(start ?? 0, end ?? a.length);
  return sliceIndexes(a.length, start, end, step).map((i) => a[i] as T);
}

/** The floats of a vector or matrix as a new float array. */
export function tofloats(v: readonly number[]): number[] {
  return v.slice();
}

/**
 * `n` floats from an array: the first `n`, the last one repeated if it is short
 * (`vex/arrays`: `set({1, 2})` as a vector is {1, 2, 2}); an empty array gives zeros.
 */
export function fromfloats(a: readonly number[], n: number): number[] {
  const out = new Array<number>(n);
  const last = a.length > 0 ? (a[a.length - 1] as number) : 0;
  for (let i = 0; i < n; i++) out[i] = i < a.length ? (a[i] as number) : last;
  return out;
}

/** The rows of an n×n matrix as n vectors. */
export function torows(m: readonly number[], n: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) out.push(m.slice(i * n, i * n + n));
  return out;
}

/**
 * An n×n matrix from vectors of size n as rows: the first n rows, the last row
 * repeated if there are fewer (as `fromfloats`); no rows give zeros.
 */
export function fromrows(rows: readonly (readonly number[])[], n: number): number[] {
  const out = new Array<number>(n * n).fill(0);
  if (rows.length === 0) return out;
  for (let i = 0; i < n; i++) {
    const row = rows[Math.min(i, rows.length - 1)] as readonly number[];
    for (let j = 0; j < n; j++) out[i * n + j] = row[j] ?? 0;
  }
  return out;
}

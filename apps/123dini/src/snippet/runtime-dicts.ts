// Run-time helpers for dicts (SideFX `vex/dicts`). A dict is a JS `Map` from
// string keys to tagged values `{ type, value }`, `type` a tag as in
// runtime-arrays.ts (`float`, `vector`, `int[]`, `dict`, …). A read asks for the
// type its context needs:
// - a missing key gives that type's zero;
// - a value stored with that type is given as it is;
// - otherwise it is converted where possible: int ↔ float (float → int
//   truncates), a number → a vector of copies or a matrix with it on the
//   diagonal, a vector or matrix → another size (as the casts do), int[] ↔ float[];
//   any other pair gives the zero (`// houdini-check`).
// Values are stored as given; the generated code copies arrays and dicts before
// storing them (see runtime-arrays.ts).
import { zeroOfTag } from "./runtime-arrays.js";
import { MAX_ARRAY_LENGTH, runLimit } from "./runtime-limits.js";

export type DictEntry = { readonly type: string; readonly value: unknown };
export type Dict = Map<string, DictEntry>;

const VECTOR_SIZES: Readonly<Record<string, number>> = { vector2: 2, vector: 3, vector4: 4 };
const MATRIX_SIZES: Readonly<Record<string, number>> = { matrix2: 2, matrix3: 3, matrix: 4 };

/** `d[key] = value`, stored with its type `tag`. */
export function dset(d: Dict, key: string, tag: string, value: unknown): void {
  if (d.size >= MAX_ARRAY_LENGTH && !d.has(key)) runLimit(`a dict would grow past ${MAX_ARRAY_LENGTH} entries`);
  d.set(key, { type: tag, value });
}

/** `d[key]` as the type `tag` names. */
export function dget(d: Dict, key: string, tag: string): unknown {
  const entry = d.get(key);
  if (entry === undefined) return zeroOfTag(tag);
  if (entry.type === tag) return entry.value;
  const converted = convertEntry(entry, tag);
  return converted === undefined ? zeroOfTag(tag) : converted;
}

function isNumberTag(tag: string): boolean {
  return tag === "int" || tag === "float";
}

function convertEntry(entry: DictEntry, tag: string): unknown {
  const from = entry.type;
  const value = entry.value;
  if (isNumberTag(from) && typeof value === "number") {
    if (tag === "float") return value;
    if (tag === "int") return Math.trunc(value) | 0;
    const v = VECTOR_SIZES[tag];
    if (v !== undefined) return new Array<number>(v).fill(value);
    const m = MATRIX_SIZES[tag];
    if (m !== undefined) {
      const out = new Array<number>(m * m).fill(0);
      for (let i = 0; i < m; i++) out[i * m + i] = value;
      return out;
    }
    return undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const fromVector = VECTOR_SIZES[from];
  const toVector = VECTOR_SIZES[tag];
  if (fromVector !== undefined && toVector !== undefined) {
    const pad = [0, 0, 0, 1];
    return Array.from({ length: toVector }, (_, i): number => (i < fromVector ? (value[i] as number) : (pad[i] as number)));
  }
  const fromMatrix = MATRIX_SIZES[from];
  const toMatrix = MATRIX_SIZES[tag];
  if (fromMatrix !== undefined && toMatrix !== undefined) {
    const out = new Array<number>(toMatrix * toMatrix).fill(0);
    for (let i = 0; i < toMatrix; i++) {
      for (let j = 0; j < toMatrix; j++) {
        out[i * toMatrix + j] = i < fromMatrix && j < fromMatrix ? (value[i * fromMatrix + j] as number) : i === j ? 1 : 0;
      }
    }
    return out;
  }
  if (from === "int[]" && tag === "float[]") return value.slice();
  if (from === "float[]" && tag === "int[]") return value.map((x: number) => Math.trunc(x) | 0);
  return undefined;
}

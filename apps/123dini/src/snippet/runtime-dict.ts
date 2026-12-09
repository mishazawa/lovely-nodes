// Run-time helpers of the dict functions (functions-dict.ts; the language's own
// dict helpers are in runtime-dicts.ts). `dremove` changes the caller's own dict
// in place (ADR 0005, "By-reference parameters of library functions").
import type { Dict } from "./runtime-dicts.js";

/** `keys(d)`: the keys in ascending order (as `printf` shows a dict). */
export function dkeys(d: Dict): string[] {
  return [...d.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** `isvalidindex(d, key)`: 1 when `d` has `key`. */
export function dvalid(d: Dict, key: string): number {
  return d.has(key) ? 1 : 0;
}

/** `removeindex(d, key)`: removes `key`; 1 if it was there, else 0. */
export function dremove(d: Dict, key: string): number {
  return d.delete(key) ? 1 : 0;
}

// Run-time helpers of the group functions (functions-groups.ts): membership of
// any element of an input, and group patterns. Like every geometry read they see
// the inputs as they came in, never the run's own writes; a missing input, group
// or element reads as not a member.
//
// A group pattern is a list of tokens separated by spaces, applied left to right:
// - `name`, or a glob over group names (`left*`, `?_side`, `[ab]`): adds every
//   member of each matching group;
// - `*` alone: every element;
// - a number `5`, a range `0-10` (either way round, inclusive) or `0-10:2`
//   (every second): adds those elements; numbers past the end are skipped;
// - `^token`: removes what the token would add. A pattern that starts with `^`
//   starts from every element (`^left` is everything but left).
// - An empty pattern is every element.
// Vertex numbers are linear. Attribute patterns (`@Cd.x>0.5`) are not supported.
// // houdini-check: `*` as every element, the empty pattern, the leading `^`.
import type { ElementTable, Geometry, GroupClass } from "../geometry/index.js";
import { globMatch } from "./glob.js";

function tableOf(geometry: Geometry, groupClass: GroupClass): ElementTable {
  return groupClass === "point" ? geometry.points : groupClass === "vertex" ? geometry.vertices : geometry.primitives;
}

/** `inpointgroup` and its family: 1 if `element` of input `input` is in group `name`, else 0. */
export function ingroup(
  inputs: readonly (Geometry | undefined)[],
  input: number,
  groupClass: GroupClass,
  name: string,
  element: number,
): number {
  const geometry = inputs[input];
  if (geometry === undefined) return 0;
  const membership = tableOf(geometry, groupClass).groups.get(name);
  if (membership === undefined || !Number.isInteger(element)) return 0;
  return membership[element] === 1 ? 1 : 0;
}

/** `expandpointgroup` and its family: the element numbers a pattern selects, ascending. */
export function expandgroup(
  inputs: readonly (Geometry | undefined)[],
  input: number,
  groupClass: GroupClass,
  pattern: string,
): number[] {
  const geometry = inputs[input];
  if (geometry === undefined) return [];
  const mask = patternMask(tableOf(geometry, groupClass), pattern);
  const result: number[] = [];
  for (let row = 0; row < mask.length; row++) if (mask[row] === 1) result.push(row);
  return result;
}

/** `npointsgroup` and its family: how many elements a pattern selects. */
export function ngroup(inputs: readonly (Geometry | undefined)[], input: number, groupClass: GroupClass, pattern: string): number {
  const geometry = inputs[input];
  if (geometry === undefined) return 0;
  const mask = patternMask(tableOf(geometry, groupClass), pattern);
  let count = 0;
  for (let row = 0; row < mask.length; row++) count += mask[row] as number;
  return count;
}

/** Masks already computed per table (tables are immutable, so a mask never goes stale). */
const MASKS = new WeakMap<ElementTable, Map<string, Uint8Array>>();
const MASKS_PER_TABLE = 256;

/** The rows a pattern selects, one 0/1 byte per row. The result is shared: never write into it. */
export function patternMask(table: ElementTable, pattern: string): Uint8Array {
  let cached = MASKS.get(table);
  const found = cached?.get(pattern);
  if (found !== undefined) return found;
  const mask = evaluatePattern(table, pattern);
  if (cached === undefined) {
    cached = new Map();
    MASKS.set(table, cached);
  }
  if (cached.size >= MASKS_PER_TABLE) cached.clear();
  cached.set(pattern, mask);
  return mask;
}

const RANGE = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/;

function evaluatePattern(table: ElementTable, pattern: string): Uint8Array {
  const count = table.count;
  const mask = new Uint8Array(count);
  const tokens = pattern.split(/\s+/).filter((token) => token !== "");
  if (tokens.length === 0 || (tokens[0] as string).startsWith("^")) mask.fill(1);
  for (const token of tokens) {
    const remove = token.startsWith("^");
    const body = remove ? token.slice(1) : token;
    const value = remove ? 0 : 1;
    const range = RANGE.exec(body);
    if (range !== null) {
      const from = Number(range[1]);
      const to = range[2] === undefined ? from : Number(range[2]);
      const step = Math.max(1, range[3] === undefined ? 1 : Number(range[3]));
      const low = Math.min(from, to);
      const high = Math.min(Math.max(from, to), count - 1);
      for (let row = low; row <= high; row += step) mask[row] = value;
      continue;
    }
    if (body === "*") {
      mask.fill(value);
      continue;
    }
    for (const [name, membership] of table.groups) {
      if (!globMatch(body, name)) continue;
      for (let row = 0; row < count; row++) if (membership[row] === 1) mask[row] = value;
    }
  }
  return mask;
}

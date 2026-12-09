// Group patterns: which rows of a table a pattern such as `left* ^3 0-10:2` selects.
// Used by every operation's Group parm and by the snippet functions that take a
// pattern (`expandpointgroup`, `nearpoints`, …).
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
import type { ElementTable } from "./geometry.js";
import { globMatch } from "./glob.js";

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

/** Whether a pattern selects every element whatever the geometry: empty, or `*` alone. */
export function isEveryElement(pattern: string): boolean {
  const trimmed = pattern.trim();
  return trimmed === "" || trimmed === "*";
}

/** A pattern naming exactly these element numbers, runs as ranges: `[0, 1, 2, 5, 7, 8]` → `0-2 5 7-8`. */
export function numbersPattern(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    const first = sorted[i] as number;
    let last = first;
    while (i + 1 < sorted.length && sorted[i + 1] === last + 1) {
      i++;
      last = sorted[i] as number;
    }
    parts.push(first === last ? String(first) : `${first}-${last}`);
    i++;
  }
  return parts.join(" ");
}

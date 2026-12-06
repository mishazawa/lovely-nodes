import type { NodeType, NodeTypeRef, NodeTypeRegistry } from "@lovely-nodes/core";
import { shortTypeName } from "./scene.js";
import { NO_TAB_FILTER, passesTabFilter, type TabMenuFilter } from "./tab-filter.js";

/** One node type offered by the Tab menu. */
export type TabMenuItem = {
  readonly nodeType: NodeTypeRef;
  /** What the list shows: the type's `label`, e.g. `Flip Horizontal`, or its short name when it has none. */
  readonly label: string;
  /** The short type name, e.g. `hflip`; new nodes are named after it. */
  readonly name: string;
};

/**
 * The node types matching `query`, best first, case ignored. Ranks, best first:
 * 1. the label, short name or an alias starts with the query;
 * 2. the query is made of starts of the label's (or an alias's) words, in order,
 *    Houdini-style: `ctp` or `copy po` finds Copy to Points, `awra` Attribute Wrangle;
 * 3. the label, short name or an alias contains the query;
 * 4. the full reference contains it;
 * 5. the query's characters appear in order in the label, short name or an alias;
 * 6. … or in the full reference.
 * Ties are sorted by label. An empty query lists every type by label. `filter`
 * hides types by port type first (see `TabMenuFilter`); by default nothing is hidden.
 */
export function tabMenuItems(types: NodeTypeRegistry, query: string, filter: TabMenuFilter = NO_TAB_FILTER): TabMenuItem[] {
  const needle = query.trim().toLowerCase();
  const ranked: { item: TabMenuItem; rank: number }[] = [];
  for (const [nodeType, definition] of Object.entries(types)) {
    if (!passesTabFilter(types, nodeType, filter)) continue;
    const name = shortTypeName(nodeType);
    const item = { nodeType, label: definition.label ?? name, name };
    const rank = matchRank(item, definition, needle);
    if (rank !== null) ranked.push({ item, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || compareText(a.item.label, b.item.label) || compareText(a.item.nodeType, b.item.nodeType));
  return ranked.map((entry) => entry.item);
}

/** Moves the highlighted row by `step`, staying inside the list; -1 when the list is empty. */
export function stepHighlight(index: number, step: number, count: number): number {
  if (count === 0) return -1;
  return Math.min(Math.max(index + step, 0), count - 1);
}

/** Lower is better; null when the item does not match. */
function matchRank(item: TabMenuItem, definition: NodeType, needle: string): number | null {
  if (needle === "") return 0;
  const names = [item.label, item.name, ...(definition.aliases ?? [])].map((text) => text.toLowerCase());
  const reference = item.nodeType.toLowerCase();
  if (names.some((text) => text.startsWith(needle))) return 0;
  const compact = needle.replace(/[^a-z0-9]+/g, "");
  if (compact !== "" && names.some((text) => matchesWordStarts(compact, wordsOf(text), 0))) return 1;
  if (names.some((text) => text.includes(needle))) return 2;
  if (reference.includes(needle)) return 3;
  if (names.some((text) => isSubsequence(needle, text))) return 4;
  if (isSubsequence(needle, reference)) return 5;
  return null;
}

/** `Copy to Points` → `["copy", "to", "points"]`. */
function wordsOf(text: string): string[] {
  return text.split(/[^a-z0-9]+/).filter((word) => word !== "");
}

/**
 * True when `needle` splits into pieces that each start one of `words`, in
 * order, from `words[from]` on; words may be skipped. `ctp` is c·t·p of
 * copy·to·points, `awra` is a·wra of attribute·wrangle.
 */
function matchesWordStarts(needle: string, words: readonly string[], from: number): boolean {
  if (needle === "") return true;
  for (let index = from; index < words.length; index++) {
    const word = words[index] ?? "";
    let shared = 0;
    while (shared < word.length && shared < needle.length && word[shared] === needle[shared]) shared++;
    // Try the longest piece first: `copypo` should take all of `copy`.
    for (let length = shared; length > 0; length--) {
      if (matchesWordStarts(needle.slice(length), words, index + 1)) return true;
    }
  }
  return false;
}

/** True when every character of `needle` appears in `text` in order. */
function isSubsequence(needle: string, text: string): boolean {
  let at = 0;
  for (const char of text) {
    if (char === needle[at]) at++;
    if (at === needle.length) return true;
  }
  return false;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

import type { NodeTypeRef, NodeTypeRegistry } from "@lovely-nodes/core";
import { shortTypeName } from "./scene.js";
import { NO_TAB_FILTER, passesTabFilter, type TabMenuFilter } from "./tab-filter.js";

/** One node type offered by the Tab menu. */
export type TabMenuItem = {
  readonly nodeType: NodeTypeRef;
  /** The short name shown in the list, e.g. `hflip`. */
  readonly label: string;
};

/**
 * The node types matching `query`, best first. A type matches when the query's
 * characters appear in order in its short name or full reference (fuzzy, case
 * ignored). A name that starts with the query ranks first, then one that
 * contains it, then any other in-order match; ties are sorted by name. An
 * empty query lists every type by name. `filter` hides types by port type
 * first (see `TabMenuFilter`); by default nothing is hidden.
 */
export function tabMenuItems(types: NodeTypeRegistry, query: string, filter: TabMenuFilter = NO_TAB_FILTER): TabMenuItem[] {
  const needle = query.trim().toLowerCase();
  const ranked: { item: TabMenuItem; rank: number }[] = [];
  for (const nodeType of Object.keys(types)) {
    if (!passesTabFilter(types, nodeType, filter)) continue;
    const item = { nodeType, label: shortTypeName(nodeType) };
    const rank = matchRank(item, needle);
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
function matchRank(item: TabMenuItem, needle: string): number | null {
  if (needle === "") return 0;
  const label = item.label.toLowerCase();
  const reference = item.nodeType.toLowerCase();
  if (label.startsWith(needle)) return 0;
  if (label.includes(needle)) return 1;
  if (reference.includes(needle)) return 2;
  if (isSubsequence(needle, label)) return 3;
  if (isSubsequence(needle, reference)) return 4;
  return null;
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

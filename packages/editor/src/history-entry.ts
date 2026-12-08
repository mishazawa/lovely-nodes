import type { Graph, Path, StoreEvent } from "@lovely-nodes/core";
import { itemsIn, withItems, type BoxesAndNotes, type NetworkBox, type StickyNote } from "./boxes-notes.js";
import type { EditorDiff } from "./editor-diff.js";
import type { EditorState } from "./editor-state.js";
import type { Point } from "./geometry.js";
import {
  boxesChange,
  layoutChange,
  type BoxesPatch,
  type History,
  type HistoryEntry,
  type LayoutChange,
  type NetworkItemsPatch,
} from "./history.js";
import type { Layout } from "./layout.js";
import { isNetwork } from "./navigation.js";
import { appearanceChange, type AppearancePatch } from "./node-appearance.js";

/**
 * The history entry of a one-shot step (ADR 0019): `graph` (the inverse core
 * returned, or null) and the editor change between the states before and
 * after the step, by what it touched: the positions and the networks `diff`
 * (the comparison that also makes the editor events) found changed. Null when
 * the step changed neither the graph nor positions, boxes, notes or appearances:
 * navigation and selection are not in the history.
 */
export function entryOfStep(
  before: EditorState,
  after: EditorState,
  diff: EditorDiff,
  graph: HistoryEntry["graph"],
): HistoryEntry | null {
  const layout = diff.positions.length === 0 ? null : layoutChange(before.layout, after.layout, diff.positions);
  const boxes = diff.networks.length === 0 ? null : boxesChange(before.boxes, after.boxes, diff.networks);
  const appearance = appearanceChange(before.appearance, after.appearance, diff.appearance);
  if (graph === null && layout === null && boxes === null && appearance === null) return null;
  const entry: HistoryEntry = boxes === null ? { graph, layout } : { graph, layout, boxes };
  return appearance === null ? entry : { ...entry, appearance };
}

/** `layout` with `positions` put back, only for nodes `graph` has; `layout` itself when nothing changes. */
export function putBackPositions(layout: Layout, positions: Layout, graph: Graph): Layout {
  let next: Record<Path, Point> | null = null;
  for (const [path, position] of Object.entries(positions)) {
    if (graph.nodes[path] === undefined) continue;
    const current = layout[path];
    if (current !== undefined && current.x === position.x && current.y === position.y) continue;
    next ??= { ...layout };
    next[path] = position;
  }
  return next ?? layout;
}

/**
 * `boxes` with the items of `patch` put back (null removes one), only in
 * networks `graph` has, and memberships only for nodes it has. `boxes` itself
 * when nothing changes.
 */
export function putBackBoxes(boxes: BoxesAndNotes, patch: BoxesPatch, graph: Graph): BoxesAndNotes {
  let next = boxes;
  for (const [network, items] of Object.entries(patch)) {
    if (!isNetwork(graph, network)) continue;
    const current = itemsIn(next, network);
    const members = putBackRecord(current.members, items.members, (path) => graph.nodes[path] !== undefined);
    const networkBoxes = putBackRecord<NetworkBox>(current.boxes, items.boxes, () => true);
    const notes = putBackRecord<StickyNote>(current.notes, items.notes, () => true);
    if (members === current.members && networkBoxes === current.boxes && notes === current.notes) continue;
    next = withItems(next, network, { boxes: networkBoxes, notes, members });
  }
  return next;
}

function putBackRecord<T>(
  record: Readonly<Record<string, T>>,
  patch: Readonly<Record<string, T | null>>,
  allowed: (key: string) => boolean,
): Readonly<Record<string, T>> {
  let next: Record<string, T> | null = null;
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed(key)) continue;
    if (value === null ? record[key] === undefined : record[key] === value) continue;
    next ??= { ...record };
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return next ?? record;
}

/**
 * Every entry of `history` with its paths moved by the renames in `events`
 * (a foreign change, which the history does not record), so undo puts
 * positions and memberships back under the nodes' new paths. Graph parts are
 * left alone: an inverse that no longer applies is refused when undone.
 */
export function followHistoryRenames(history: History, events: readonly StoreEvent[]): History {
  let moved: Map<Path, Path> | null = null;
  for (const event of events) {
    if (event.type !== "node:renamed") continue;
    moved ??= new Map();
    for (const { from, to } of event.renames) moved.set(from, to);
  }
  if (moved === null) return history;
  const renames = moved;
  const follow = (entry: HistoryEntry): HistoryEntry => followEntry(entry, renames);
  return { undo: history.undo.map(follow), redo: history.redo.map(follow) };
}

function followEntry(entry: HistoryEntry, moved: ReadonlyMap<Path, Path>): HistoryEntry {
  const layout: LayoutChange | null =
    entry.layout === null ? null : { before: renameKeys(entry.layout.before, moved), after: renameKeys(entry.layout.after, moved) };
  let followed: HistoryEntry = { ...entry, layout };
  const boxes = entry.boxes;
  if (boxes !== undefined && boxes !== null) {
    followed = { ...followed, boxes: { before: renamePatch(boxes.before, moved), after: renamePatch(boxes.after, moved) } };
  }
  const appearance = entry.appearance;
  if (appearance !== undefined && appearance !== null) {
    const before: AppearancePatch = renameKeys(appearance.before, moved);
    const after: AppearancePatch = renameKeys(appearance.after, moved);
    followed = { ...followed, appearance: { before, after } };
  }
  return followed;
}

function renamePatch(patch: BoxesPatch, moved: ReadonlyMap<Path, Path>): BoxesPatch {
  const result: Record<Path, NetworkItemsPatch> = {};
  for (const [network, items] of Object.entries(patch)) {
    result[moved.get(network) ?? network] = { ...items, members: renameKeys(items.members, moved) };
  }
  return result;
}

function renameKeys<T>(record: Readonly<Record<Path, T>>, moved: ReadonlyMap<Path, Path>): Readonly<Record<Path, T>> {
  const result: Record<Path, T> = {};
  for (const [path, value] of Object.entries(record)) result[moved.get(path) ?? path] = value;
  return result;
}

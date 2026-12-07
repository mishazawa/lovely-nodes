import type { Command, Path } from "@lovely-nodes/core";
import { itemsIn, type BoxesAndNotes, type NetworkBox, type NetworkBoxesAndNotes, type StickyNote } from "./boxes-notes.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";

/**
 * Node positions an entry touches: `before` is what undo puts back, `after`
 * what redo puts back. Only the touched paths are listed.
 */
export type LayoutChange = {
  readonly before: Layout;
  readonly after: Layout;
};

/**
 * The boxes, notes and memberships of one network an entry touched, each with
 * its value on one side of the entry; null means it was not there.
 */
export type NetworkItemsPatch = {
  readonly boxes: Readonly<Record<string, NetworkBox | null>>;
  readonly notes: Readonly<Record<string, StickyNote | null>>;
  /** Node path → box id, or null for no box. */
  readonly members: Readonly<Record<Path, string | null>>;
};

/** Touched boxes, notes and memberships by network path. */
export type BoxesPatch = Readonly<Record<Path, NetworkItemsPatch>>;

/**
 * Boxes and notes (ADR 0015) an entry touched, by what it touched (ADR 0019):
 * `before` is what undo puts back, `after` what redo puts back. Never whole
 * snapshots: those would bring back old paths after a foreign rename.
 */
export type BoxesChange = {
  readonly before: BoxesPatch;
  readonly after: BoxesPatch;
};

/**
 * One step of the editor history (ADR 0013): a graph part, a layout part
 * and/or a boxes-and-notes part. The editor parts hold only what the entry
 * touched (ADR 0019).
 * `graph` holds the commands that take the graph the other way: on the undo
 * stack the inverse to dispatch for undo, on the redo stack the inverse that
 * undo's dispatch returned, which redo dispatches.
 */
export type HistoryEntry = {
  readonly graph: readonly Command[] | null;
  readonly layout: LayoutChange | null;
  /** Absent when the entry leaves boxes and notes alone. */
  readonly boxes?: BoxesChange | null;
};

/** A continuous gesture whose steps join one entry, e.g. `parm:/eq1/contrast`. */
export type OpenEntry = {
  readonly key: string;
  /** True once a step has landed, so later steps merge into the top undo entry. */
  readonly started: boolean;
};

export type History = {
  readonly undo: readonly HistoryEntry[];
  readonly redo: readonly HistoryEntry[];
  readonly open: OpenEntry | null;
};

export const EMPTY_HISTORY: History = { undo: [], redo: [], open: null };

export function canUndo(history: History): boolean {
  return history.undo.length > 0;
}

export function canRedo(history: History): boolean {
  return history.redo.length > 0;
}

/**
 * Records a new entry and clears redo. While a keyed entry is open, every
 * step after its first merges into the entry the first one made, so undo
 * returns to the state before the whole gesture.
 */
export function pushEntry(history: History, entry: HistoryEntry): History {
  const open = history.open;
  const top = history.undo[history.undo.length - 1];
  if (open !== null && open.started && top !== undefined) {
    return { undo: [...history.undo.slice(0, -1), mergeEntries(top, entry)], redo: [], open };
  }
  return {
    undo: [...history.undo, entry],
    redo: [],
    open: open === null ? null : { key: open.key, started: true },
  };
}

/**
 * Opens a keyed entry for a continuous gesture. Opening the key that is
 * already open keeps merging into it; another key starts a new entry.
 */
export function openEntry(history: History, key: string): History {
  if (history.open !== null && history.open.key === key) return history;
  return { ...history, open: { key, started: false } };
}

/** Ends the open keyed entry: the next step starts an entry of its own. */
export function closeEntry(history: History): History {
  return history.open === null ? history : { ...history, open: null };
}

/**
 * The entry the open keyed gesture has made so far, or null when no keyed
 * entry is open or none of its steps has landed yet.
 */
export function openEntryMade(history: History): HistoryEntry | null {
  return history.open !== null && history.open.started ? entryToUndo(history) : null;
}

/**
 * After the open gesture's changes were taken back (a cancelled gesture):
 * drops the entry it made, if any, and closes it. Redo stays as the gesture's
 * first step left it, i.e. cleared.
 */
export function discardOpenEntry(history: History): History {
  if (history.open === null) return history;
  const undo = history.open.started ? history.undo.slice(0, -1) : history.undo;
  return { undo, redo: history.redo, open: null };
}

/** The entry undo applies next, or null when there is nothing to undo. */
export function entryToUndo(history: History): HistoryEntry | null {
  return history.undo[history.undo.length - 1] ?? null;
}

/** The entry redo applies next, or null when there is nothing to redo. */
export function entryToRedo(history: History): HistoryEntry | null {
  return history.redo[history.redo.length - 1] ?? null;
}

/**
 * After the top undo entry was applied: moves it to redo with `inverse`, the
 * inverse the undo dispatch returned (null for a layout-only entry). Undo
 * closes any open keyed entry.
 */
export function undone(history: History, inverse: readonly Command[] | null): History {
  const entry = entryToUndo(history);
  if (entry === null) return history;
  return {
    undo: history.undo.slice(0, -1),
    redo: [...history.redo, withGraph(entry, inverse)],
    open: null,
  };
}

/** After the top redo entry was applied: moves it back to undo with the inverse the redo dispatch returned. */
export function redone(history: History, inverse: readonly Command[] | null): History {
  const entry = entryToRedo(history);
  if (entry === null) return history;
  return {
    undo: [...history.undo, withGraph(entry, inverse)],
    redo: history.redo.slice(0, -1),
    open: null,
  };
}

/** `entry` with its graph part swapped for `inverse`; the other parts carry over. */
function withGraph(entry: HistoryEntry, inverse: readonly Command[] | null): HistoryEntry {
  const moved: HistoryEntry = { graph: inverse, layout: entry.layout };
  return entry.boxes === undefined || entry.boxes === null ? moved : { ...moved, boxes: entry.boxes };
}

/**
 * `older` followed by `newer` as one entry: undo runs the newer inverse first,
 * restores the positions (and boxes and notes) from before the older step, and
 * redo lands on those after the newer one.
 */
export function mergeEntries(older: HistoryEntry, newer: HistoryEntry): HistoryEntry {
  const merged: HistoryEntry = { graph: mergeGraph(older.graph, newer.graph), layout: mergeLayout(older.layout, newer.layout) };
  const boxes = mergeBoxes(older.boxes ?? null, newer.boxes ?? null);
  return boxes === null ? merged : { ...merged, boxes };
}

function mergeBoxes(older: BoxesChange | null, newer: BoxesChange | null): BoxesChange | null {
  if (older === null) return newer;
  if (newer === null) return older;
  // The earliest known value of each item wins for before, the latest for after.
  return { before: mergePatches(newer.before, older.before), after: mergePatches(older.after, newer.after) };
}

/** `base` with every item of `over` laid over it, network by network. */
function mergePatches(base: BoxesPatch, over: BoxesPatch): BoxesPatch {
  const merged: Record<Path, NetworkItemsPatch> = { ...base };
  for (const [network, patch] of Object.entries(over)) {
    const under = merged[network];
    merged[network] =
      under === undefined
        ? patch
        : {
            boxes: { ...under.boxes, ...patch.boxes },
            notes: { ...under.notes, ...patch.notes },
            members: { ...under.members, ...patch.members },
          };
  }
  return merged;
}

/**
 * The boxes, notes and memberships that differ between `before` and `after`,
 * or null when none does. Only `networks` are compared when given (the
 * networks `diffEditorStates` found changed); every network otherwise.
 */
export function boxesChange(before: BoxesAndNotes, after: BoxesAndNotes, networks?: readonly Path[]): BoxesChange | null {
  if (before === after) return null;
  const from: Record<Path, NetworkItemsPatch> = {};
  const to: Record<Path, NetworkItemsPatch> = {};
  const compared = networks ?? [...new Set([...Object.keys(before), ...Object.keys(after)])];
  for (const network of compared) {
    const patches = networkPatches(itemsIn(before, network), itemsIn(after, network));
    if (patches === null) continue;
    from[network] = patches.before;
    to[network] = patches.after;
  }
  return Object.keys(from).length === 0 ? null : { before: from, after: to };
}

function networkPatches(
  before: NetworkBoxesAndNotes,
  after: NetworkBoxesAndNotes,
): { before: NetworkItemsPatch; after: NetworkItemsPatch } | null {
  if (before === after) return null;
  const boxes = changedValues(before.boxes, after.boxes);
  const notes = changedValues(before.notes, after.notes);
  const members = changedValues(before.members, after.members);
  if (boxes === null && notes === null && members === null) return null;
  return {
    before: { boxes: boxes?.before ?? {}, notes: notes?.before ?? {}, members: members?.before ?? {} },
    after: { boxes: boxes?.after ?? {}, notes: notes?.after ?? {}, members: members?.after ?? {} },
  };
}

/** The keys whose values differ (by identity: edits make new objects), with null for a missing side. */
function changedValues<T>(
  before: Readonly<Record<string, T>>,
  after: Readonly<Record<string, T>>,
): { before: Record<string, T | null>; after: Record<string, T | null> } | null {
  if (before === after) return null;
  const from: Record<string, T | null> = {};
  const to: Record<string, T | null> = {};
  let changed = false;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[key];
    const next = after[key];
    if (old === next) continue;
    from[key] = old ?? null;
    to[key] = next ?? null;
    changed = true;
  }
  return changed ? { before: from, after: to } : null;
}

function mergeGraph(older: readonly Command[] | null, newer: readonly Command[] | null): readonly Command[] | null {
  if (older === null) return newer;
  if (newer === null) return older;
  return [...newer, ...older];
}

function mergeLayout(older: LayoutChange | null, newer: LayoutChange | null): LayoutChange | null {
  if (older === null) return newer;
  if (newer === null) return older;
  // The earliest known position of each path wins for before, the latest for after.
  return { before: { ...newer.before, ...older.before }, after: { ...older.after, ...newer.after } };
}

/**
 * The layout change between two layouts for `paths`, or null when none of
 * them moved. A path missing from `before` (a node just created) is left out
 * of it: undo has nothing to put back there.
 */
export function layoutChange(before: Layout, after: Layout, paths: readonly Path[]): LayoutChange | null {
  const from: Record<Path, Point> = {};
  const to: Record<Path, Point> = {};
  let changed = false;
  for (const path of paths) {
    const old = before[path];
    const next = after[path];
    if (old !== undefined) from[path] = old;
    if (next !== undefined) to[path] = next;
    if (old?.x !== next?.x || old?.y !== next?.y) changed = true;
  }
  return changed ? { before: from, after: to } : null;
}

/**
 * The positions of the nodes a transaction deletes (their descendants too),
 * kept on both sides so undoing the delete puts them back where they were.
 */
export function deletedPositions(layout: Layout, commands: readonly Command[]): LayoutChange | null {
  const kept: Record<Path, Point> = {};
  let any = false;
  for (const command of commands) {
    if (command.type !== "node/delete") continue;
    for (const path of Object.keys(layout)) {
      const position = layout[path];
      if (position === undefined || !isSelfOrDescendant(path, command.path)) continue;
      kept[path] = position;
      any = true;
    }
  }
  return any ? { before: kept, after: kept } : null;
}

function isSelfOrDescendant(path: Path, ancestor: Path): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

/** `layout` with `positions` put back. */
export function restorePositions(layout: Layout, positions: Layout): Layout {
  return Object.keys(positions).length === 0 ? layout : { ...layout, ...positions };
}

/** Whether undo or redo became possible or impossible between two histories (`history:changed`). */
export function undoRedoChanged(before: History, after: History): boolean {
  return canUndo(before) !== canUndo(after) || canRedo(before) !== canRedo(after);
}

import type { Command, Path } from "@lovely-nodes/core";
import type { AppearanceChange } from "./node-appearance.js";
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
  /** Node appearances (colours, ADR 0033) the entry touched; absent when it left them alone. */
  readonly appearance?: AppearanceChange | null;
};

export type History = {
  readonly undo: readonly HistoryEntry[];
  readonly redo: readonly HistoryEntry[];
};

export const EMPTY_HISTORY: History = { undo: [], redo: [] };

export function canUndo(history: History): boolean {
  return history.undo.length > 0;
}

export function canRedo(history: History): boolean {
  return history.redo.length > 0;
}

/** Records a new entry and clears redo. */
export function pushEntry(history: History, entry: HistoryEntry): History {
  return { undo: [...history.undo, entry], redo: [] };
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
 * inverse the undo dispatch returned (null for a layout-only entry).
 */
export function undone(history: History, inverse: readonly Command[] | null): History {
  const entry = entryToUndo(history);
  if (entry === null) return history;
  return {
    undo: history.undo.slice(0, -1),
    redo: [...history.redo, withGraph(entry, inverse)],
  };
}

/** After the top redo entry was applied: moves it back to undo with the inverse the redo dispatch returned. */
export function redone(history: History, inverse: readonly Command[] | null): History {
  const entry = entryToRedo(history);
  if (entry === null) return history;
  return {
    undo: [...history.undo, withGraph(entry, inverse)],
    redo: history.redo.slice(0, -1),
  };
}

/** `entry` with its graph part swapped for `inverse`; the other parts carry over. */
function withGraph(entry: HistoryEntry, inverse: readonly Command[] | null): HistoryEntry {
  return { ...entry, graph: inverse };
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

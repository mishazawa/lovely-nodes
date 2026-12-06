import type { Command, Store, TransactionResult } from "@lovely-nodes/core";
import {
  EMPTY_HISTORY,
  canRedo,
  canUndo,
  closeEntry,
  entryToRedo,
  entryToUndo,
  openEntry,
  pushEntry,
  redone,
  undone,
  type BoxesChange,
  type History,
  type HistoryEntry,
  type LayoutChange,
} from "./history.js";
import type { BoxesAndNotes } from "./boxes-notes.js";
import type { Layout } from "./layout.js";

/**
 * What changed in the history; `positions` are the node positions an undo or
 * redo puts back, `boxes` the boxes and notes it puts back (absent when the
 * entry left them alone). For an undo or redo, `entry` is the entry in its
 * forward form: `graph` holds the change the entry stands for (what redo
 * dispatches, against the graph as it is just after an undo or just before a
 * redo) and `layout` its positions; null for `record` and `clear`.
 */
export type HistoryChange = {
  readonly kind: "record" | "undo" | "redo" | "clear";
  readonly positions: Layout;
  readonly boxes?: BoxesAndNotes;
  readonly entry: HistoryEntry | null;
};

export type HistoryListener = (change: HistoryChange) => void;

/**
 * The editor's one undo history over a store (ADR 0013). Every graph change
 * the editor makes goes through `dispatch`; layout-only changes through
 * `record`. Whoever owns the layout (the network view) listens and puts back
 * the positions an undo or redo hands it.
 */
export type EditorHistory = {
  /**
   * Dispatches one transaction; on success records its inverse (and `layout`,
   * if given) as one entry. `boxes` is asked for the boxes-and-notes part once
   * the store has applied the transaction and its listeners have followed the
   * events (a delete drops memberships), so the entry can put them back.
   */
  readonly dispatch: (
    commands: readonly Command[],
    layout?: LayoutChange | null,
    boxes?: () => BoxesChange | null,
  ) => TransactionResult;
  /** Records an entry without a graph part, e.g. a node move or a box edit; nothing happens when both parts are null. */
  readonly record: (layout: LayoutChange | null, boxes?: BoxesChange | null) => void;
  /** Opens a keyed entry: following dispatches and records merge into one entry until `close`. */
  readonly open: (key: string) => void;
  readonly close: () => void;
  /** Returns false when there is nothing to undo or the store refused the inverse. */
  readonly undo: () => boolean;
  /** Returns false when there is nothing to redo or the store refused it. */
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Forgets every entry, e.g. after `store.replace`. */
  readonly clear: () => void;
  readonly getHistory: () => History;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: HistoryListener) => () => void;
};

export function createEditorHistory(store: Store): EditorHistory {
  let history: History = EMPTY_HISTORY;
  const listeners = new Set<HistoryListener>();

  function notify(change: HistoryChange): void {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(change);
    }
  }

  function dispatch(
    commands: readonly Command[],
    layout: LayoutChange | null = null,
    boxes?: () => BoxesChange | null,
  ): TransactionResult {
    const result = store.dispatch(commands);
    if (!result.ok) return result;
    history = pushEntry(history, entryOf(result.inverse, layout, boxes?.() ?? null));
    notify({ kind: "record", positions: {}, entry: null });
    return result;
  }

  function record(layout: LayoutChange | null, boxes: BoxesChange | null = null): void {
    if (layout === null && boxes === null) return;
    history = pushEntry(history, entryOf(null, layout, boxes));
    notify({ kind: "record", positions: {}, entry: null });
  }

  function undo(): boolean {
    const entry = entryToUndo(history);
    if (entry === null) return false;
    let inverse: readonly Command[] | null = null;
    if (entry.graph !== null) {
      const result = store.dispatch(entry.graph);
      // An inverse always applies to the graph it was made for; refuse rather than corrupt history.
      if (!result.ok) return false;
      inverse = result.inverse;
    }
    history = undone(history, inverse);
    notify(withBoxes({ kind: "undo", positions: entry.layout?.before ?? {}, entry: { graph: inverse, layout: entry.layout } }, entry.boxes?.before));
    return true;
  }

  function redo(): boolean {
    const entry = entryToRedo(history);
    if (entry === null) return false;
    let inverse: readonly Command[] | null = null;
    if (entry.graph !== null) {
      const result = store.dispatch(entry.graph);
      if (!result.ok) return false;
      inverse = result.inverse;
    }
    history = redone(history, inverse);
    notify(withBoxes({ kind: "redo", positions: entry.layout?.after ?? {}, entry: { graph: entry.graph, layout: entry.layout } }, entry.boxes?.after));
    return true;
  }

  return {
    dispatch,
    record,
    open: (key) => {
      history = openEntry(history, key);
    },
    close: () => {
      history = closeEntry(history);
    },
    undo,
    redo,
    canUndo: () => canUndo(history),
    canRedo: () => canRedo(history),
    clear: () => {
      history = EMPTY_HISTORY;
      notify({ kind: "clear", positions: {}, entry: null });
    },
    getHistory: () => history,
    subscribe(listener) {
      const subscription: HistoryListener = (change) => listener(change);
      listeners.add(subscription);
      return () => {
        listeners.delete(subscription);
      };
    },
  };
}

function entryOf(graph: readonly Command[] | null, layout: LayoutChange | null, boxes: BoxesChange | null): HistoryEntry {
  return boxes === null ? { graph, layout } : { graph, layout, boxes };
}

function withBoxes(change: HistoryChange, boxes: BoxesAndNotes | undefined): HistoryChange {
  return boxes === undefined ? change : { ...change, boxes };
}

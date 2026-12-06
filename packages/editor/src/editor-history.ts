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
  type History,
  type LayoutChange,
} from "./history.js";
import type { Layout } from "./layout.js";

/** What changed in the history; `positions` are the node positions an undo or redo puts back. */
export type HistoryChange = {
  readonly kind: "record" | "undo" | "redo" | "clear";
  readonly positions: Layout;
};

export type HistoryListener = (change: HistoryChange) => void;

/**
 * The editor's one undo history over a store (ADR 0013). Every graph change
 * the editor makes goes through `dispatch`; layout-only changes through
 * `record`. Whoever owns the layout (the network view) listens and puts back
 * the positions an undo or redo hands it.
 */
export type EditorHistory = {
  /** Dispatches one transaction; on success records its inverse (and `layout`, if given) as one entry. */
  readonly dispatch: (commands: readonly Command[], layout?: LayoutChange | null) => TransactionResult;
  /** Records a layout-only entry, e.g. a node move. */
  readonly record: (layout: LayoutChange) => void;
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

  function dispatch(commands: readonly Command[], layout: LayoutChange | null = null): TransactionResult {
    const result = store.dispatch(commands);
    if (!result.ok) return result;
    history = pushEntry(history, { graph: result.inverse, layout });
    notify({ kind: "record", positions: {} });
    return result;
  }

  function record(layout: LayoutChange): void {
    history = pushEntry(history, { graph: null, layout });
    notify({ kind: "record", positions: {} });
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
    notify({ kind: "undo", positions: entry.layout?.before ?? {} });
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
    notify({ kind: "redo", positions: entry.layout?.after ?? {} });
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
      notify({ kind: "clear", positions: {} });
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

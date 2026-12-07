import type { Command, TransactionResult } from "@lovely-nodes/core";
import type { BoxesChange, BoxesPatch, History, HistoryEntry, LayoutChange } from "./history.js";
import type { Layout } from "./layout.js";

/**
 * What changed in the history; `positions` are the node positions an undo or
 * redo puts back, `boxes` the boxes, notes and memberships it puts back
 * (absent when the entry left them alone). For an undo or redo, `entry` is the
 * entry in its forward form: `graph` holds the change the entry stands for
 * (what redo dispatches, against the graph as it is just after an undo or just
 * before a redo) and `layout` its positions; null for `record`, `clear` and
 * `discard`. A `discard` puts back `positions` (and `boxes`) like an undo.
 */
export type HistoryChange = {
  readonly kind: "record" | "undo" | "redo" | "clear" | "discard";
  readonly positions: Layout;
  readonly boxes?: BoxesPatch;
  readonly entry: HistoryEntry | null;
};

export type HistoryListener = (change: HistoryChange) => void;

/**
 * Transitional (ADR 0019): the editor store's history as the pointer gestures
 * and the Parameter panel's slider and ladder still use it, until they become
 * intents of the editor store (the gesture and panel issues delete it). Every
 * method works on the editor store's own stacks: `dispatch` is the editor
 * store's own change, undo and redo are the editor store's, and the editor
 * store puts back what an undo, redo or discard restores in its own state.
 */
export type EditorHistory = {
  /**
   * Dispatches one transaction as the editor store's own change; on success
   * records its inverse (and `layout`, if given) as one entry. `boxes` is
   * asked for the boxes-and-notes part once the editor store has followed the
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
  /**
   * Cancels the open keyed entry: takes back every step it made (the store
   * returns to the state before the gesture) and drops the entry, so nothing
   * is left to undo for it. Returns false when the store refused to take the
   * steps back; the entry is then closed and kept.
   */
  readonly discard: () => boolean;
  /** The editor store's `undo`. */
  readonly undo: () => boolean;
  /** The editor store's `redo`. */
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Forgets every entry. */
  readonly clear: () => void;
  readonly getHistory: () => History;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: HistoryListener) => () => void;
};

import type { Command, Graph, NodeTypeRegistry, Store, StoreBatch, StoreEvent, TransactionResult } from "@lovely-nodes/core";
import { layoutEveryNetwork } from "./auto-layout.js";
import { diffEditorStates, type EditorEvent } from "./editor-diff.js";
import type { EditorHistory, HistoryChange, HistoryListener } from "./editor-history.js";
import type { EditorData } from "./editor-section.js";
import { editorDataOf, initialEditorState, type EditorState } from "./editor-state.js";
import { followEvents } from "./follow-events.js";
import {
  EMPTY_HISTORY,
  canRedo,
  canUndo,
  closeEntry,
  discardOpenEntry,
  entryToRedo,
  entryToUndo,
  openEntry,
  openEntryMade,
  pushEntry,
  redone,
  undoRedoChanged,
  undone,
  type BoxesChange,
  type History,
  type HistoryEntry,
  type LayoutChange,
} from "./history.js";
import { entryOfStep, followHistoryRenames, putBackBoxes, putBackPositions } from "./history-entry.js";
import { historyNote } from "./history-note.js";
import { intentStep } from "./intent-steps.js";
import type { Intent } from "./intents.js";
import { withStepChanges } from "./step-changes.js";

/** One change of the editor store, delivered once to every listener (ADR 0019). */
export type EditorNotification = {
  readonly state: EditorState;
  /** The running gesture; always null until gestures move into the editor store, so every change is committed. */
  readonly gesture: null;
  /** The store's graph after the change. */
  readonly graph: Graph;
  /** Core's events of the change, then the editor's. */
  readonly events: readonly (StoreEvent | EditorEvent)[];
  /**
   * A message for the user, shown once; null when there is none. A refusal
   * (the state unchanged, no events) says why; an undo or redo that changed
   * another network names it.
   */
  readonly message: string | null;
};

export type EditorListener = (notification: EditorNotification) => void;

/** What `dispatch` did: `ok` is false when the intent was refused, and `message` then says why. */
export type EditorDispatchResult = {
  readonly ok: boolean;
  readonly message: string | null;
};

export type EditorStoreOptions = {
  /** Core's store; the editor store follows every batch it delivers. */
  readonly store: Store;
  readonly types: NodeTypeRegistry;
  /** Editor data to start from (e.g. a loaded scene file); missing positions are auto-laid out. */
  readonly data?: EditorData;
};

export type EditorStore = {
  /** Core's store the editor store sits beside; the graph is read from it. */
  readonly store: Store;
  /** The node types the editor store was made with. */
  readonly types: NodeTypeRegistry;
  readonly getState: () => EditorState;
  /** The part of the state saved in a scene file. */
  readonly getData: () => EditorData;
  /**
   * Runs a one-shot intent: its step, core's transaction, following core's
   * events, the step's state changes, one history entry (none for navigation
   * and selection), then one notification. A refusal (by the step or by core)
   * leaves the state unchanged, notifies only its message and logs the reason.
   */
  readonly dispatch: (intent: Intent) => EditorDispatchResult;
  /**
   * Takes back the latest entry: dispatches its inverse, then puts back the
   * positions, boxes, notes and memberships it touched, for nodes that exist.
   * Returns false when there is nothing to undo or core refused the inverse
   * (refused with a message, the state unchanged).
   */
  readonly undo: () => boolean;
  /** Applies the latest undone entry again; false as for `undo`. */
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: EditorListener) => () => void;
  /**
   * Swaps in a whole graph and its editor data (e.g. a loaded scene file),
   * emptying the selection and clearing the history, in one notification.
   */
  readonly replace: (graph: Graph, data: EditorData) => void;
  /**
   * Transitional, until the gestures move into the editor store: replaces the
   * state with `change(state)` (missing positions auto-laid out) and notifies,
   * unless `change` returned the state itself. Not recorded in the history.
   */
  readonly update: (change: (state: EditorState) => EditorState) => void;
  /**
   * Transitional, until the gestures and the Parameter panel's slider and
   * ladder become intents: the history interface they use, over this editor
   * store's own stacks.
   */
  readonly history: EditorHistory;
  /** Stops following core's store and drops every listener. */
  readonly destroy: () => void;
};

const HISTORY_CHANGED: EditorEvent = { type: "history:changed" };
const REFUSED = "That change was refused";

/**
 * The editor's state and history beside core's store, one per core store (ADR
 * 0019). It follows every batch core's store delivers (a foreign `dispatch`
 * or `replace`) with one pure function and notifies its listeners once per
 * change, with core's events and the editor events in one list. A foreign
 * change is not recorded; the entries already recorded follow its renames.
 *
 * Delivery is synchronous, as in core's store: a change made from inside a
 * listener applies at once, but its notification is queued and delivered only
 * after every listener has seen the current one.
 */
export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const { store, types } = options;
  let state = initialEditorState(store.getGraph(), options.data);
  let history: History = EMPTY_HISTORY;
  const listeners = new Set<EditorListener>();
  const historyListeners = new Set<HistoryListener>();
  const pending: EditorNotification[] = [];
  let delivering = false;

  /** An own dispatch under way: the first dispatch batch core delivers during the call is its own. */
  let ownCall: { claimed: boolean; deferred: StoreBatch[] } | null = null;
  /**
   * Graphs of own dispatches whose batches core queued (a dispatch made while
   * core was delivering): each is recognised once, by a dispatch batch with
   * that graph, then forgotten. A `replace` batch is never one of them.
   */
  const ownQueued: Graph[] = [];
  /** The data `replace` asked for, used when core delivers the replace of that graph. */
  let replacing: { readonly graph: Graph; readonly data: EditorData } | null = null;

  function notify(notification: EditorNotification): void {
    pending.push(notification);
    if (delivering) return;
    delivering = true;
    try {
      let next = pending.shift();
      while (next !== undefined) {
        deliver(next);
        next = pending.shift();
      }
    } finally {
      // A throwing listener aborts the rest of delivery; drop what is left so
      // the next change starts clean.
      pending.length = 0;
      delivering = false;
    }
  }

  function deliver(notification: EditorNotification): void {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(notification);
    }
  }

  function notifyHistory(change: HistoryChange): void {
    for (const listener of [...historyListeners]) {
      if (historyListeners.has(listener)) listener(change);
    }
  }

  /**
   * Makes `next` the state and notifies once: core's events, the editor
   * events between the state before and `next`, and `history:changed` when
   * the history moved from `historyBefore` in a way that changes what undo and
   * redo can do. Nothing is notified when nothing changed and there is no message.
   */
  function publish(
    next: EditorState,
    graph: Graph,
    coreEvents: readonly StoreEvent[],
    message: string | null,
    historyBefore: History,
  ): void {
    const diff = diffEditorStates(state, next);
    state = next;
    const events: (StoreEvent | EditorEvent)[] = [...coreEvents, ...diff.events];
    if (undoRedoChanged(historyBefore, history)) events.push(HISTORY_CHANGED);
    if (events.length === 0 && message === null) return;
    notify({ state, gesture: null, graph, events, message });
  }

  /** A refusal: the state stays, the message is notified and the reason logged. */
  function refuse(message: string, reason: unknown): void {
    console.warn(`lovely-nodes: ${message}`, reason);
    notify({ state, gesture: null, graph: store.getGraph(), events: [], message });
  }

  function followBatch(batch: StoreBatch): void {
    let base = state;
    const historyBefore = history;
    if (batch.source === "replace") {
      if (replacing !== null && replacing.graph === batch.graph) {
        base = initialEditorState(batch.graph, replacing.data);
        replacing = null;
      }
      history = EMPTY_HISTORY;
    } else {
      history = followHistoryRenames(history, batch.events);
    }
    publish(followEvents(base, batch.events, batch.graph, types), batch.graph, batch.events, null, historyBefore);
  }

  const unsubscribe = store.subscribe((batch) => {
    if (batch.source === "dispatch") {
      if (ownCall !== null && !ownCall.claimed) {
        // Followed by the own dispatch from the result it returns.
        ownCall.claimed = true;
        return;
      }
      const queued = ownQueued.indexOf(batch.graph);
      if (queued !== -1) {
        ownQueued.splice(queued, 1);
        return;
      }
    }
    if (ownCall !== null) {
      // A batch caused by the own one, delivered before it returned: followed after it.
      ownCall.deferred.push(batch);
      return;
    }
    followBatch(batch);
  });

  /**
   * Dispatches `commands` to core as the editor store's own change, then runs
   * `settle` with the result (the caller follows it and notifies), then
   * follows the foreign batches core delivered during the call.
   */
  function ownDispatch(commands: readonly Command[], settle: (result: TransactionResult) => void): TransactionResult {
    const call = { claimed: false, deferred: [] as StoreBatch[] };
    ownCall = call;
    let result: TransactionResult;
    try {
      result = store.dispatch(commands);
    } finally {
      ownCall = null;
    }
    if (result.ok && !call.claimed) ownQueued.push(result.graph);
    settle(result);
    for (const batch of call.deferred) followBatch(batch);
    return result;
  }

  function dispatch(intent: Intent): EditorDispatchResult {
    const before = state;
    const step = intentStep({ state: before, graph: store.getGraph(), types }, intent);
    if (step.transaction === null) {
      if (step.state === before) {
        if (step.message === null) return { ok: true, message: null };
        refuse(step.message, intent);
        return { ok: false, message: step.message };
      }
      const graph = store.getGraph();
      settleStep(before, withStepChanges(before, step.state, before, graph), graph, [], null, step.message);
      return { ok: true, message: step.message };
    }
    let outcome: EditorDispatchResult = { ok: true, message: step.message };
    ownDispatch(step.transaction, (result) => {
      if (!result.ok) {
        refuse(REFUSED, result.error);
        outcome = { ok: false, message: REFUSED };
        return;
      }
      const followed = followEvents(before, result.events, result.graph, types);
      settleStep(before, withStepChanges(before, step.state, followed, result.graph), result.graph, result.events, result.inverse, step.message);
    });
    return outcome;
  }

  /** Records the entry of a one-shot step (if it made one) and publishes `next`. */
  function settleStep(
    before: EditorState,
    next: EditorState,
    graph: Graph,
    coreEvents: readonly StoreEvent[],
    inverse: readonly Command[] | null,
    message: string | null,
  ): void {
    const historyBefore = history;
    const entry = entryOfStep(before, next, diffEditorStates(before, next), inverse);
    if (entry !== null) history = pushEntry(history, entry);
    publish(next, graph, coreEvents, message, historyBefore);
    if (entry !== null) notifyHistory({ kind: "record", positions: {}, entry: null });
  }

  function undo(): boolean {
    return travel("undo");
  }

  function redo(): boolean {
    return travel("redo");
  }

  /**
   * Undo or redo: dispatches the entry's graph part, follows it, then puts
   * back the side of the entry's editor change it goes to, for nodes that
   * exist. The note naming another network is the notification's message.
   */
  function travel(kind: "undo" | "redo"): boolean {
    const entry = kind === "undo" ? entryToUndo(history) : entryToRedo(history);
    if (entry === null) return false;
    const side = kind === "undo" ? "before" : "after";
    const finish = (graph: Graph, coreEvents: readonly StoreEvent[], followed: EditorState, inverse: readonly Command[] | null): void => {
      const historyBefore = history;
      history = kind === "undo" ? undone(history, inverse) : redone(history, inverse);
      const next = putBack(followed, entry, side, graph);
      const forward: HistoryEntry = { graph: kind === "undo" ? inverse : entry.graph, layout: entry.layout };
      const change = withBoxes({ kind, positions: entry.layout?.[side] ?? {}, entry: forward }, entry, side);
      publish(next, graph, coreEvents, historyNote(change, next.navigation.network), historyBefore);
      notifyHistory(change);
    };
    if (entry.graph === null) {
      finish(store.getGraph(), [], state, null);
      return true;
    }
    let ok = false;
    ownDispatch(entry.graph, (result) => {
      if (!result.ok) {
        refuse(kind === "undo" ? "Can't undo: that change no longer applies" : "Can't redo: that change no longer applies", result.error);
        return;
      }
      ok = true;
      finish(result.graph, result.events, followEvents(state, result.events, result.graph, types), result.inverse);
    });
    return ok;
  }

  /** `followed` with one side of `entry`'s editor change put back, for nodes and networks `graph` has. */
  function putBack(followed: EditorState, entry: HistoryEntry, side: "before" | "after", graph: Graph): EditorState {
    const layout = layoutEveryNetwork(graph, putBackPositions(followed.layout, entry.layout?.[side] ?? {}, graph));
    const boxes = entry.boxes === undefined || entry.boxes === null ? followed.boxes : putBackBoxes(followed.boxes, entry.boxes[side], graph);
    return layout === followed.layout && boxes === followed.boxes ? followed : { ...followed, layout, boxes };
  }

  function replace(graph: Graph, data: EditorData): void {
    replacing = { graph, data };
    store.replace(graph);
  }

  function update(edit: (state: EditorState) => EditorState): void {
    const edited = edit(state);
    if (edited === state) return;
    const graph = store.getGraph();
    const layout = layoutEveryNetwork(graph, edited.layout);
    publish(layout === edited.layout ? edited : { ...edited, layout }, graph, [], null, history);
  }

  // ---- transitional history (gestures, slider, ladder) ----

  function historyDispatch(
    commands: readonly Command[],
    layout: LayoutChange | null = null,
    boxes?: () => BoxesChange | null,
  ): TransactionResult {
    return ownDispatch(commands, (result) => {
      if (!result.ok) return;
      const historyBefore = history;
      const previous = state;
      // The boxes part is asked for once the state has followed the events.
      state = followEvents(previous, result.events, result.graph, types);
      history = pushEntry(history, entryOf(result.inverse, layout, boxes?.() ?? null));
      const followed = state;
      state = previous;
      publish(followed, result.graph, result.events, null, historyBefore);
      notifyHistory({ kind: "record", positions: {}, entry: null });
    });
  }

  function record(layout: LayoutChange | null, boxes: BoxesChange | null = null): void {
    if (layout === null && boxes === null) return;
    const historyBefore = history;
    history = pushEntry(history, entryOf(null, layout, boxes));
    publish(state, store.getGraph(), [], null, historyBefore);
    notifyHistory({ kind: "record", positions: {}, entry: null });
  }

  function discard(): boolean {
    const entry = openEntryMade(history);
    const finish = (graph: Graph, coreEvents: readonly StoreEvent[], followed: EditorState): void => {
      const historyBefore = history;
      history = discardOpenEntry(history);
      const next = entry === null ? followed : putBack(followed, entry, "before", graph);
      publish(next, graph, coreEvents, null, historyBefore);
      notifyHistory(withBoxes({ kind: "discard", positions: entry?.layout?.before ?? {}, entry: null }, entry, "before"));
    };
    if (entry === null || entry.graph === null) {
      finish(store.getGraph(), [], state);
      return true;
    }
    let ok = false;
    ownDispatch(entry.graph, (result) => {
      if (!result.ok) {
        history = closeEntry(history);
        return;
      }
      ok = true;
      finish(result.graph, result.events, followEvents(state, result.events, result.graph, types));
    });
    return ok;
  }

  function clear(): void {
    const historyBefore = history;
    history = EMPTY_HISTORY;
    publish(state, store.getGraph(), [], null, historyBefore);
    notifyHistory({ kind: "clear", positions: {}, entry: null });
  }

  const transitionalHistory: EditorHistory = {
    dispatch: historyDispatch,
    record,
    open: (key) => {
      history = openEntry(history, key);
    },
    close: () => {
      history = closeEntry(history);
    },
    discard,
    undo,
    redo,
    canUndo: () => canUndo(history),
    canRedo: () => canRedo(history),
    clear,
    getHistory: () => history,
    subscribe(listener) {
      const subscription: HistoryListener = (change) => listener(change);
      historyListeners.add(subscription);
      return () => {
        historyListeners.delete(subscription);
      };
    },
  };

  function subscribe(listener: EditorListener): () => void {
    // Wrap so the same function subscribed twice gets two independent subscriptions.
    const subscription: EditorListener = (notification) => listener(notification);
    listeners.add(subscription);
    return () => {
      listeners.delete(subscription);
    };
  }

  function destroy(): void {
    unsubscribe();
    listeners.clear();
    historyListeners.clear();
  }

  return {
    store,
    types,
    getState: () => state,
    getData: () => editorDataOf(state),
    dispatch,
    undo,
    redo,
    canUndo: () => canUndo(history),
    canRedo: () => canRedo(history),
    subscribe,
    replace,
    update,
    history: transitionalHistory,
    destroy,
  };
}

function entryOf(graph: readonly Command[] | null, layout: LayoutChange | null, boxes: BoxesChange | null): HistoryEntry {
  return boxes === null ? { graph, layout } : { graph, layout, boxes };
}

function withBoxes(change: HistoryChange, entry: HistoryEntry | null, side: "before" | "after"): HistoryChange {
  const boxes = entry?.boxes;
  return boxes === undefined || boxes === null ? change : { ...change, boxes: boxes[side] };
}

/*
 * PROTOTYPE — throwaway, never merges into develop (mishazawa/lovely-nodes#158).
 * A draft editor store: the only path from the editor to core's store.
 */
import type { Command, Graph, NodeTypeRegistry, Store, StoreBatch, StoreEvent, TransactionResult } from "@lovely-nodes/core";
import type { BoxesAndNotes } from "../boxes-notes.js";
import type { Layout } from "../layout.js";
import { EMPTY_SELECTION } from "../scene.js";
import { followState, snapshot, undoOfSent, type Before, type EditorState, type Gesture, type Message, type Step } from "./editor-state.js";

/** The undoable part of the state, as whole snapshots (structural sharing keeps them cheap). */
export type Undoable = { readonly layout: Layout; readonly boxes: BoxesAndNotes };

/**
 * One history entry: `graph` is what to dispatch to move along the stack it
 * sits on (undo stack: the inverse; redo stack: the inverse undo returned).
 * `before` is in terms of the graph before the change, `after` of the graph after it.
 */
export type Entry = { readonly graph: readonly Command[] | null; readonly before: Undoable; readonly after: Undoable };

export type Phase = "gesture" | "committed";

export type EditorNotice = {
  readonly state: EditorState;
  readonly gesture: Gesture | null;
  readonly phase: Phase;
  readonly events: readonly StoreEvent[];
  readonly message: Message | null;
};

export type EditorStore = {
  readonly getState: () => EditorState;
  readonly getGesture: () => Gesture | null;
  readonly getHistory: () => { readonly undo: readonly Entry[]; readonly redo: readonly Entry[] };
  /** Runs one step; false when its transaction was refused (state untouched). */
  readonly apply: (step: Step) => boolean;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly subscribe: (listener: (notice: EditorNotice) => void) => () => void;
};

export function createEditorStore(store: Store, types: NodeTypeRegistry, initial: EditorState): EditorStore {
  let state = initial;
  let gesture: Gesture | null = null;
  let undoStack: readonly Entry[] = [];
  let redoStack: readonly Entry[] = [];
  const listeners = new Set<(notice: EditorNotice) => void>();

  // Own batches are recognised by their graph, never by listener order:
  // - delivered synchronously inside our dispatch: buffered, sorted out once dispatch returns;
  // - delivered later (we dispatched from inside a core listener): the graph is in `ownGraphs`.
  const ownGraphs = new WeakSet<Graph>();
  let dispatching = false;
  let buffered: StoreBatch[] = [];

  store.subscribe((batch) => {
    if (dispatching) {
      buffered.push(batch);
      return;
    }
    if (ownGraphs.has(batch.graph)) return;
    onForeign(batch);
  });

  function dispatchOwn(commands: readonly Command[]): TransactionResult {
    dispatching = true;
    let result: TransactionResult;
    try {
      result = store.dispatch(commands);
    } finally {
      dispatching = false;
    }
    if (result.ok) ownGraphs.add(result.graph);
    return result;
  }

  /** Foreign batches that arrived while we were dispatching, handled after our own step is settled. */
  function drainBuffered(): void {
    const batches = buffered;
    buffered = [];
    for (const batch of batches) if (!ownGraphs.has(batch.graph)) onForeign(batch);
  }

  function onForeign(batch: StoreBatch): void {
    if (batch.source === "replace") {
      gesture = null;
      undoStack = [];
      redoStack = [];
      state = { ...state, selection: EMPTY_SELECTION, selectedItem: null };
      notify(batch.events, null);
      return;
    }
    if (gesture !== null) {
      // The gesture completes as it is: what it has done becomes an entry, recorded
      // in terms of the graph before the foreign change; what it only planned is dropped.
      record(gesture.before, state, undoOfSent(gesture.sent));
      gesture = null;
    }
    state = followState(state, batch.events, batch.graph, types);
    notify(batch.events, null);
  }

  function record(before: Before, after: EditorState, graph: readonly Command[] | null): void {
    if (graph === null && before.layout === after.layout && before.boxes === after.boxes) return;
    undoStack = [...undoStack, { graph, before: undoable(before), after: undoable(after) }];
    redoStack = [];
  }

  function apply(step: Step): boolean {
    const previous = gesture;
    const input = { state, gesture, graph: store.getGraph(), types };
    const result = step(input);
    let next = result.state;
    let nextGesture = result.gesture;
    let events: readonly StoreEvent[] = [];
    let inverse: readonly Command[] | null = null;

    if (result.transaction !== null) {
      const dispatched = dispatchOwn(result.transaction);
      if (!dispatched.ok) {
        notify([], { text: `Refused: ${dispatched.error.type}`, isProblem: true });
        drainBuffered();
        return false;
      }
      events = dispatched.events;
      inverse = dispatched.inverse;
      // A cancel puts a snapshot back; everything else is followed through its own events.
      if (result.restore !== true) next = followState(next, events, dispatched.graph, types);
      if (nextGesture !== null) nextGesture = { ...nextGesture, sent: [...nextGesture.sent, inverse] };
    }

    if (result.restore !== true && nextGesture === null) {
      if (previous !== null) {
        const sentUndo = undoOfSent(previous.sent);
        record(previous.before, next, joinUndo(inverse, sentUndo));
      } else {
        record(snapshot(state), next, inverse);
      }
    }

    state = next;
    gesture = nextGesture;
    notify(events, result.message);
    drainBuffered();
    return true;
  }

  function undo(): boolean {
    const entry = undoStack[undoStack.length - 1];
    if (gesture !== null || entry === undefined) return false;
    const moved = travel(entry, "before");
    if (moved === null) return false;
    undoStack = undoStack.slice(0, -1);
    redoStack = [...redoStack, moved];
    drainBuffered();
    return true;
  }

  function redo(): boolean {
    const entry = redoStack[redoStack.length - 1];
    if (gesture !== null || entry === undefined) return false;
    const moved = travel(entry, "after");
    if (moved === null) return false;
    redoStack = redoStack.slice(0, -1);
    undoStack = [...undoStack, moved];
    drainBuffered();
    return true;
  }

  /** Dispatches the entry's graph part, follows, then puts the snapshot back. Returns the entry for the other stack. */
  function travel(entry: Entry, to: "before" | "after"): Entry | null {
    let events: readonly StoreEvent[] = [];
    let graph: readonly Command[] | null = null;
    if (entry.graph !== null) {
      const dispatched = dispatchOwn(entry.graph);
      if (!dispatched.ok) return null;
      events = dispatched.events;
      graph = dispatched.inverse;
      state = followState(state, events, dispatched.graph, types);
    }
    state = { ...state, ...entry[to] };
    notify(events, null);
    return { ...entry, graph };
  }

  function notify(events: readonly StoreEvent[], message: Message | null): void {
    const notice: EditorNotice = { state, gesture, phase: gesture === null ? "committed" : "gesture", events, message };
    for (const listener of [...listeners]) listener(notice);
  }

  return {
    getState: () => state,
    getGesture: () => gesture,
    getHistory: () => ({ undo: undoStack, redo: redoStack }),
    apply,
    undo,
    redo,
    subscribe(listener) {
      const subscription = (notice: EditorNotice): void => listener(notice);
      listeners.add(subscription);
      return () => {
        listeners.delete(subscription);
      };
    },
  };
}

function undoable(from: Before): Undoable {
  return { layout: from.layout, boxes: from.boxes };
}

/** Undo the release's own transaction first, then what the gesture sent before it. */
function joinUndo(last: readonly Command[] | null, earlier: readonly Command[] | null): readonly Command[] | null {
  if (last === null) return earlier;
  if (earlier === null) return last;
  return [...last, ...earlier];
}

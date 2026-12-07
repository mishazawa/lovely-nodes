import type { Command, Graph, NodeTypeRegistry, Store, StoreBatch, StoreEvent, TransactionResult } from "@lovely-nodes/core";
import { layoutEveryNetwork } from "./auto-layout.js";
import { diffEditorStates, type EditorEvent } from "./editor-diff.js";
import type { EditorData } from "./editor-section.js";
import { editorDataOf, initialEditorState, type EditorState } from "./editor-state.js";
import { followEvents } from "./follow-events.js";

/** One change of the editor store, delivered once to every listener (ADR 0019). */
export type EditorNotification = {
  readonly state: EditorState;
  /** The running gesture; always null until gestures move into the editor store, so every change is committed. */
  readonly gesture: null;
  /** The store's graph after the change. */
  readonly graph: Graph;
  /** Core's events of the change, then the editor's. */
  readonly events: readonly (StoreEvent | EditorEvent)[];
  /** A message for the user (a refusal, an undo elsewhere), shown once; null when there is none. */
  readonly message: string | null;
};

export type EditorListener = (notification: EditorNotification) => void;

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
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: EditorListener) => () => void;
  /** Swaps in a whole graph and its editor data (e.g. a loaded scene file), emptying the selection, in one notification. */
  readonly replace: (graph: Graph, data: EditorData) => void;
  /**
   * Transitional, until intents and the history move into the editor store:
   * replaces the state with `change(state)` (missing positions auto-laid out)
   * and notifies, unless `change` returned the state itself.
   */
  readonly update: (change: (state: EditorState) => EditorState) => void;
  /** Stops following core's store and drops every listener. */
  readonly destroy: () => void;
};

/**
 * The editor store with the one way it changes the graph itself: `commit`
 * dispatches a transaction to core's store and follows it as the editor
 * store's own change. Not exported from the package: intents are built on it.
 */
export type EditorStoreWithCommit = EditorStore & {
  readonly commit: (commands: readonly Command[]) => TransactionResult;
};

/**
 * The editor's state beside core's store, one per core store (ADR 0019). It
 * follows every batch core's store delivers (a foreign `dispatch` or
 * `replace`) with one pure function and notifies its listeners once per
 * change, with core's events and the editor events in one list.
 *
 * Delivery is synchronous, as in core's store: a change made from inside a
 * listener applies at once, but its notification is queued and delivered only
 * after every listener has seen the current one.
 */
export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const { commit: _commit, ...editorStore } = createEditorStoreWithCommit(options);
  return editorStore;
}

export function createEditorStoreWithCommit(options: EditorStoreOptions): EditorStoreWithCommit {
  const { store, types } = options;
  let state = initialEditorState(store.getGraph(), options.data);
  const listeners = new Set<EditorListener>();
  const pending: EditorNotification[] = [];
  let delivering = false;

  /** A `commit` under way: the first dispatch batch core delivers during the call is its own. */
  let ownCall: { claimed: boolean; deferred: StoreBatch[] } | null = null;
  /**
   * Graphs of own dispatches whose batches core queued (a commit made while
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

  /** Makes `next` the state and notifies once, with `coreEvents` before the editor events. */
  function change(next: EditorState, graph: Graph, coreEvents: readonly StoreEvent[], message: string | null): void {
    const diff = diffEditorStates(state, next);
    state = next;
    notify({ state, gesture: null, graph, events: [...coreEvents, ...diff.events], message });
  }

  function followBatch(batch: StoreBatch): void {
    let base = state;
    if (batch.source === "replace" && replacing !== null && replacing.graph === batch.graph) {
      base = initialEditorState(batch.graph, replacing.data);
      replacing = null;
    }
    change(followEvents(base, batch.events, batch.graph, types), batch.graph, batch.events, null);
  }

  const unsubscribe = store.subscribe((batch) => {
    if (batch.source === "dispatch") {
      if (ownCall !== null && !ownCall.claimed) {
        // Followed by `commit` from the result it returns.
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
      // A batch caused by the own one, delivered before `commit` returned: followed after it.
      ownCall.deferred.push(batch);
      return;
    }
    followBatch(batch);
  });

  function commit(commands: readonly Command[]): TransactionResult {
    const call = { claimed: false, deferred: [] as StoreBatch[] };
    ownCall = call;
    let result: TransactionResult;
    try {
      result = store.dispatch(commands);
    } finally {
      ownCall = null;
    }
    if (result.ok) {
      if (!call.claimed) ownQueued.push(result.graph);
      change(followEvents(state, result.events, result.graph, types), result.graph, result.events, null);
    }
    for (const batch of call.deferred) followBatch(batch);
    return result;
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
    change(layout === edited.layout ? edited : { ...edited, layout }, graph, [], null);
  }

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
  }

  return {
    store,
    types,
    getState: () => state,
    getData: () => editorDataOf(state),
    subscribe,
    replace,
    update,
    destroy,
    commit,
  };
}

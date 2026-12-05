import { applyTransaction, type TransactionResult } from "./apply-transaction.js";
import type { Command } from "./command.js";
import type { StoreEvent } from "./event.js";
import type { Graph } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";

export type StoreSource = "dispatch" | "undo" | "redo" | "replace";

/** What a listener receives: one call per successful transaction. */
export type StoreBatch = {
  readonly events: readonly StoreEvent[];
  /** The graph after the transaction; already the store's graph when the batch was made. */
  readonly graph: Graph;
  readonly source: StoreSource;
};

export type StoreListener = (batch: StoreBatch) => void;

export type Store = {
  readonly getGraph: () => Graph;
  /** Applies one transaction and pushes one undo entry; a success clears the redo stack. */
  readonly dispatch: (commands: readonly Command[]) => TransactionResult;
  /** Returns false when there is nothing to undo. */
  readonly undo: () => boolean;
  /** Returns false when there is nothing to redo. */
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: StoreListener) => () => void;
  /** Swaps in a whole graph (e.g. a loaded file): clears history, emits `graph:replaced`. */
  readonly replace: (graph: Graph) => void;
};

/** One undo entry: the commands as dispatched and the commands that undo them. */
type HistoryEntry = {
  readonly forward: readonly Command[];
  readonly inverse: readonly Command[];
};

/**
 * The one stateful edge of core: holds the current graph, the undo and redo
 * stacks, and the listeners.
 *
 * Delivery is synchronous. A dispatch, undo, redo or replace made from inside a
 * listener changes the graph and returns its result at once, but its batch is
 * queued and delivered only after every listener has seen the current batch,
 * so all listeners see batches in the same order.
 */
export function createStore(options: { readonly graph: Graph; readonly types: NodeTypeRegistry }): Store {
  const { types } = options;
  let graph = options.graph;
  let undoStack: HistoryEntry[] = [];
  let redoStack: HistoryEntry[] = [];
  const listeners = new Set<StoreListener>();
  const pending: StoreBatch[] = [];
  let delivering = false;

  function notify(batch: StoreBatch): void {
    pending.push(batch);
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
      // the next transaction starts clean.
      pending.length = 0;
      delivering = false;
    }
  }

  function deliver(batch: StoreBatch): void {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(batch);
    }
  }

  function dispatch(commands: readonly Command[]): TransactionResult {
    const result = applyTransaction(graph, commands, types);
    if (!result.ok) return result;
    graph = result.graph;
    undoStack.push({ forward: commands, inverse: result.inverse });
    redoStack = [];
    notify({ events: result.events, graph, source: "dispatch" });
    return result;
  }

  function undo(): boolean {
    const entry = undoStack[undoStack.length - 1];
    if (entry === undefined) return false;
    const result = applyTransaction(graph, entry.inverse, types);
    // An inverse always applies to the graph it was made for; refuse rather than corrupt history.
    if (!result.ok) return false;
    graph = result.graph;
    undoStack.pop();
    redoStack.push(entry);
    notify({ events: result.events, graph, source: "undo" });
    return true;
  }

  function redo(): boolean {
    const entry = redoStack[redoStack.length - 1];
    if (entry === undefined) return false;
    const result = applyTransaction(graph, entry.forward, types);
    if (!result.ok) return false;
    graph = result.graph;
    redoStack.pop();
    undoStack.push({ forward: entry.forward, inverse: result.inverse });
    notify({ events: result.events, graph, source: "redo" });
    return true;
  }

  function subscribe(listener: StoreListener): () => void {
    // Wrap so the same function subscribed twice gets two independent subscriptions.
    const subscription: StoreListener = (batch) => listener(batch);
    listeners.add(subscription);
    return () => {
      listeners.delete(subscription);
    };
  }

  function replace(next: Graph): void {
    graph = next;
    undoStack = [];
    redoStack = [];
    notify({ events: [{ type: "graph:replaced" }], graph, source: "replace" });
  }

  return {
    getGraph: () => graph,
    dispatch,
    undo,
    redo,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    subscribe,
    replace,
  };
}

import { applyTransaction, type TransactionResult } from "./apply-transaction.js";
import type { Command } from "./command.js";
import type { StoreEvent } from "./event.js";
import type { Graph } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";

/** Undo and redo are dispatches made by the editor (ADR 0013), so they have no source of their own. */
export type StoreSource = "dispatch" | "replace";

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
  /** Applies one transaction and returns its result; on success the result carries the inverse. */
  readonly dispatch: (commands: readonly Command[]) => TransactionResult;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: StoreListener) => () => void;
  /** Swaps in a whole graph (e.g. a loaded file) and emits `graph:replaced`. */
  readonly replace: (graph: Graph) => void;
};

/**
 * The one stateful edge of core: holds the current graph and the listeners,
 * and nothing else. Undo history belongs to the editor (ADR 0013); a headless
 * caller that wants undo keeps the inverses `dispatch` returns.
 *
 * Delivery is synchronous. A dispatch or replace made from inside a listener
 * changes the graph and returns its result at once, but its batch is queued
 * and delivered only after every listener has seen the current batch, so all
 * listeners see batches in the same order.
 */
export function createStore(options: { readonly graph: Graph; readonly types: NodeTypeRegistry }): Store {
  const { types } = options;
  let graph = options.graph;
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
    notify({ events: result.events, graph, source: "dispatch" });
    return result;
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
    notify({ events: [{ type: "graph:replaced" }], graph, source: "replace" });
  }

  return {
    getGraph: () => graph,
    dispatch,
    subscribe,
    replace,
  };
}

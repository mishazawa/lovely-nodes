import { describe, expect, it } from "vitest";
import type { Command } from "./command.js";
import { emptyGraph } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { createStore, type StoreBatch } from "./store.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::source::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [{ name: "rate", type: "float", default: 25 }],
  },
  {
    type: "test::filter::v1",
    inputs: [{ accepts: ["video"] }],
    outputs: [{ type: "video" }],
    parms: [],
  },
]);

const createSource: Command = { type: "node/create", nodeType: "test::source::v1", parent: "/" };
const createFilter: Command = { type: "node/create", nodeType: "test::filter::v1", parent: "/" };
const connect: Command = {
  type: "wire/connect",
  from: { node: "/source1", output: 0 },
  to: { node: "/filter1", input: 0 },
};

function setRate(value: number): Command {
  return { type: "parm/set", path: "/source1", parm: "rate", value };
}

function storeWithSource() {
  const store = createStore({ graph: emptyGraph(), types });
  store.dispatch([createSource]);
  return store;
}

function recordBatches(store: ReturnType<typeof createStore>) {
  const batches: StoreBatch[] = [];
  store.subscribe((batch) => batches.push(batch));
  return batches;
}

describe("createStore: dispatch", () => {
  it("starts from the given graph", () => {
    const graph = emptyGraph();
    const store = createStore({ graph, types });
    expect(store.getGraph()).toBe(graph);
  });

  it("applies a transaction and returns its result, inverse included", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const result = store.dispatch([createSource, createFilter, connect]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(store.getGraph()).toBe(result.graph);
    // The store keeps no history; the caller dispatches the inverse to go back.
    const back = store.dispatch(result.inverse);
    expect(back.ok).toBe(true);
    expect(store.getGraph()).toEqual(emptyGraph());
  });

  it("returns an inverse whose own inverse re-applies the transaction", () => {
    const store = storeWithSource();
    const forward = store.dispatch([setRate(30)]);
    if (!forward.ok) throw new Error("expected ok");
    const back = store.dispatch(forward.inverse);
    if (!back.ok) throw new Error("expected ok");
    expect(store.getGraph().nodes["/source1"]?.parms["rate"]).toBe(25);
    expect(store.dispatch(back.inverse).ok).toBe(true);
    expect(store.getGraph().nodes["/source1"]?.parms["rate"]).toBe(30);
  });

  it("notifies each listener once per transaction, after the graph is in place", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const seen: { batch: StoreBatch; current: unknown }[] = [];
    store.subscribe((batch) => seen.push({ batch, current: store.getGraph() }));
    store.dispatch([createSource, createFilter, connect]);
    expect(seen).toHaveLength(1);
    const [first] = seen;
    expect(first?.batch.source).toBe("dispatch");
    expect(first?.batch.graph).toBe(store.getGraph());
    expect(first?.current).toBe(store.getGraph());
    expect(first?.batch.events.map((event) => event.type)).toContain("wire:connected");
  });

  it("delivers the transaction's ordinary events", () => {
    const store = storeWithSource();
    const batches = recordBatches(store);
    store.dispatch([setRate(30)]);
    expect(batches).toEqual([
      {
        source: "dispatch",
        graph: store.getGraph(),
        events: [{ type: "parm:changed", path: "/source1", parm: "rate", value: 30, previous: 25 }],
      },
    ]);
  });

  it("on failure leaves the graph untouched and notifies nobody", () => {
    const store = storeWithSource();
    const before = store.getGraph();
    const batches = recordBatches(store);

    const result = store.dispatch([setRate(40), { type: "node/delete", path: "/missing" }]);

    expect(result).toEqual({ ok: false, error: { type: "path-not-found", path: "/missing" } });
    expect(store.getGraph()).toBe(before);
    expect(batches).toEqual([]);
  });
});

describe("createStore: subscribe", () => {
  it("stops notifying after unsubscribe", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const batches: StoreBatch[] = [];
    const unsubscribe = store.subscribe((batch) => batches.push(batch));
    store.dispatch([createSource]);
    unsubscribe();
    store.dispatch([createFilter]);
    expect(batches).toHaveLength(1);
  });

  it("queues a dispatch made from a listener until every listener has seen the current batch", () => {
    const store = storeWithSource();
    const log: string[] = [];
    let nestedResult: ReturnType<typeof store.dispatch> | undefined;

    store.subscribe((batch) => {
      log.push(`a:${batch.source}:${String(batch.graph.nodes["/source1"]?.parms["rate"])}`);
      if (nestedResult === undefined) nestedResult = store.dispatch([setRate(60)]);
    });
    store.subscribe((batch) => {
      log.push(`b:${batch.source}:${String(batch.graph.nodes["/source1"]?.parms["rate"])}`);
    });

    store.dispatch([setRate(30)]);

    expect(log).toEqual(["a:dispatch:30", "b:dispatch:30", "a:dispatch:60", "b:dispatch:60"]);
    expect(nestedResult?.ok).toBe(true);
    expect(store.getGraph().nodes["/source1"]?.parms["rate"]).toBe(60);
  });

  it("queues a replace made from a listener the same way", () => {
    const store = storeWithSource();
    const sources: string[] = [];
    let replaced = false;
    store.subscribe((batch) => {
      sources.push(`a:${batch.source}`);
      if (!replaced) {
        replaced = true;
        store.replace(emptyGraph());
      }
    });
    store.subscribe((batch) => sources.push(`b:${batch.source}`));

    store.dispatch([setRate(30)]);

    expect(sources).toEqual(["a:dispatch", "b:dispatch", "a:replace", "b:replace"]);
    expect(store.getGraph()).toEqual(emptyGraph());
  });

  it("does not call a listener unsubscribed during delivery", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const calls: string[] = [];
    let unsubscribeB = () => {};
    store.subscribe(() => {
      calls.push("a");
      unsubscribeB();
    });
    unsubscribeB = store.subscribe(() => calls.push("b"));
    store.dispatch([createSource]);
    expect(calls).toEqual(["a"]);
  });

  it("keeps delivering after a listener throws", () => {
    const store = createStore({ graph: emptyGraph(), types });
    let shouldThrow = true;
    const batches: StoreBatch[] = [];
    store.subscribe(() => {
      if (shouldThrow) throw new Error("listener bug");
    });
    store.subscribe((batch) => batches.push(batch));

    expect(() => store.dispatch([createSource])).toThrow("listener bug");
    // The graph change stays even though delivery was aborted.
    expect(store.getGraph().nodes["/source1"]).toBeDefined();
    shouldThrow = false;
    store.dispatch([createFilter]);

    expect(batches.map((batch) => batch.events[0]?.type)).toEqual(["node:created"]);
  });
});

describe("createStore: replace", () => {
  it("swaps the graph and emits graph:replaced", () => {
    const store = storeWithSource();
    const batches = recordBatches(store);
    const loaded = emptyGraph();

    store.replace(loaded);

    expect(store.getGraph()).toBe(loaded);
    expect(batches).toEqual([{ source: "replace", graph: loaded, events: [{ type: "graph:replaced" }] }]);
  });
});

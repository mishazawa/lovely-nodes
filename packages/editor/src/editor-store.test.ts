import { createStore, type Graph, type Store, type StoreEvent } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_EDITOR_DATA } from "./editor-section.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Refusal } from "./refusal.js";
import { EMPTY_SELECTION } from "./scene.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/net": subnet(), "/net/a": node("source") });

function setup(start: Graph = graph) {
  const store = createStore({ graph: start, types });
  const editorStore = createEditorStore({ store, types });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  return { store, editorStore, seen };
}

const createOwn = { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "own" } as const;

/** Creates a node as a foreign dispatch; returns core's events. */
function create(store: Store, parent: string, name: string): readonly StoreEvent[] {
  const result = store.dispatch([{ type: "node/create", nodeType: "test::source::v1", parent, name }]);
  if (!result.ok) throw new Error("refused");
  return result.events;
}

describe("createEditorStore", () => {
  it("starts with every node of a graph with no layout placed", () => {
    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types });
    expect(editorStore.getGraph()).toBe(store.getGraph());
    expect(editorStore.types).toBe(types);
    expect(Object.keys(editorStore.getState().layout).sort()).toEqual(["/net", "/net/a", "/src"]);
    expect(editorStore.getData()).toEqual({
      layout: editorStore.getState().layout,
      boxes: {},
      appearance: {},
      navigation: { network: "/", views: {} },
    });
  });

  it("reads the current graph of core's store, after a foreign change too", () => {
    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types });
    const result = store.dispatch([{ type: "node/rename", path: "/src", name: "renamed" }]);
    expect(result.ok).toBe(true);
    expect(editorStore.getGraph()).toBe(store.getGraph());
    expect(editorStore.getGraph().nodes["/renamed"]).toBeDefined();
  });

  it("starts from the given data", () => {
    const store = createStore({ graph, types });
    const data = { ...EMPTY_EDITOR_DATA, navigation: { network: "/net", views: {} } };
    expect(createEditorStore({ store, types, data }).getState().navigation.network).toBe("/net");
  });

  it("notifies a foreign dispatch once, with core's events and the editor events in one list", () => {
    const { store, editorStore, seen } = setup();
    const coreEvents = create(store, "/net", "b");
    expect(seen).toHaveLength(1);
    expect(seen[0]?.events).toEqual([...coreEvents, { type: "layout:changed", paths: ["/net/b"] }]);
    expect(seen[0]?.graph).toBe(store.getGraph());
    expect(seen[0]?.state).toBe(editorStore.getState());
    expect(seen[0]?.gesture).toBeNull();
    expect(seen[0]?.message).toBeNull();
    expect(editorStore.getState().layout["/net/b"]).toBeDefined();
  });

  it("follows a foreign rename of the current subnet", () => {
    const { store, editorStore } = setup();
    editorStore.dispatch({ type: "network/go", path: "/net" });
    editorStore.dispatch({ type: "selection/set", nodes: ["/net/a"] });
    store.dispatch([{ type: "node/rename", path: "/net", name: "grp" }]);
    expect(editorStore.getState().navigation.network).toBe("/grp");
    expect(editorStore.getState().selection.nodes).toEqual(["/grp/a"]);
  });

  describe("a foreign store.replace", () => {
    it("keeps the data of paths that still exist, empties the selection and places new nodes", () => {
      const { store, editorStore, seen } = setup();
      const before = editorStore.getState();
      editorStore.dispatch({ type: "selection/set", nodes: ["/src"] });
      store.replace(graphOf({ "/src": node("source"), "/other": node("source") }));
      const state = editorStore.getState();
      expect(state.layout["/src"]).toEqual(before.layout["/src"]);
      expect(state.layout["/net"]).toBeUndefined();
      expect(state.layout["/other"]).toBeDefined();
      expect(state.selection).toEqual(EMPTY_SELECTION);
      expect(seen.at(-1)?.events[0]).toEqual({ type: "graph:replaced" });
    });

    it("goes to the root when the current subnet is gone", () => {
      const { store, editorStore } = setup();
      editorStore.dispatch({ type: "network/go", path: "/net" });
      store.replace(graphOf({ "/src": node("source") }));
      expect(editorStore.getState().navigation.network).toBe("/");
    });

    it("is foreign even with a graph object the editor store dispatched before", () => {
      const { store, editorStore, seen } = setup();
      expect(editorStore.dispatch({ type: "graph/edit", commands: [createOwn] }).ok).toBe(true);
      const own = store.getGraph();
      editorStore.dispatch({ type: "selection/set", nodes: ["/own"] });
      seen.length = 0;
      store.replace(own);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.events).toEqual([{ type: "graph:replaced" }, { type: "selection:changed" }, { type: "history:changed" }]);
      expect(editorStore.getState().selection).toEqual(EMPTY_SELECTION);
    });

    it("is foreign even when the own dispatch of that graph is still queued in core", () => {
      const { store, editorStore, seen } = setup();
      let own: Graph | null = null;
      const stop = store.subscribe(() => {
        stop();
        // Core is delivering: the own batch and the replace are both queued.
        expect(editorStore.dispatch({ type: "graph/edit", commands: [createOwn] }).ok).toBe(true);
        own = store.getGraph();
        store.replace(store.getGraph());
      });
      create(store, "/", "first");
      expect(own).not.toBeNull();
      // The foreign create, the own create (once), then the replace.
      expect(seen.map((notification) => notification.events[0]?.type)).toEqual(["node:created", "node:created", "graph:replaced"]);
      expect(seen[1]?.graph).toBe(own);
    });
  });

  describe("an own dispatch (graph/edit)", () => {
    it("notifies its own dispatch once, with a position for the new node", () => {
      const { store, editorStore, seen } = setup();
      const coreEvents: StoreEvent[] = [];
      store.subscribe((batch) => coreEvents.push(...batch.events));
      editorStore.dispatch({ type: "graph/edit", commands: [createOwn] });
      expect(seen).toHaveLength(1);
      expect(seen[0]?.events).toEqual([...coreEvents, { type: "layout:changed", paths: ["/own"] }, { type: "history:changed" }]);
    });

    it("follows a foreign dispatch made in reaction to its own after it, in core's order", () => {
      const { store, editorStore, seen } = setup();
      const stop = store.subscribe((batch) => {
        if (batch.events[0]?.type !== "node:created") return;
        stop();
        store.dispatch([{ type: "node/rename", path: "/own", name: "renamed" }]);
      });
      editorStore.dispatch({ type: "graph/edit", commands: [createOwn] });
      expect(seen.map((notification) => notification.events[0]?.type)).toEqual(["node:created", "node:renamed"]);
      expect(editorStore.getState().layout["/renamed"]).toBeDefined();
      expect(editorStore.getState().layout["/own"]).toBeUndefined();
    });

    it("notifies only a message when core refuses", () => {
      const { editorStore, seen } = setup();
      const before = editorStore.getState();
      const result = editorStore.dispatch({ type: "graph/edit", commands: [{ type: "node/delete", path: "/missing" }] });
      expect(result.ok).toBe(false);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.events).toEqual([]);
      expect(seen[0]?.message).toBe(result.message);
      expect(editorStore.getState()).toBe(before);
      expect(editorStore.canUndo()).toBe(false);
    });

    it("reports what core refused to onRefused, with the intent's type and core's error", () => {
      const store = createStore({ graph: graphOf({ "/src": node("source") }), types });
      const refusals: Refusal[] = [];
      const editorStore = createEditorStore({ store, types, onRefused: (refusal) => refusals.push(refusal) });
      const result = editorStore.dispatch({ type: "graph/edit", commands: [{ type: "node/delete", path: "/missing" }] });
      expect(refusals).toEqual([{ action: "graph/edit", message: result.message, error: { type: "path-not-found", path: "/missing" } }]);
    });
  });

  describe("replace", () => {
    it("swaps in the graph and its data in one notification, emptying the selection", () => {
      const { store, editorStore, seen } = setup();
      editorStore.dispatch({ type: "selection/set", nodes: ["/src"] });
      seen.length = 0;
      const next = graphOf({ "/x": node("source"), "/y": node("source") });
      editorStore.replace(next, { ...EMPTY_EDITOR_DATA, layout: { "/x": { x: 9, y: 9 } } });
      expect(store.getGraph()).toBe(next);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.events[0]).toEqual({ type: "graph:replaced" });
      const state = editorStore.getState();
      expect(state.layout["/x"]).toEqual({ x: 9, y: 9 });
      expect(state.layout["/y"]).toBeDefined();
      expect(state.layout["/src"]).toBeUndefined();
      expect(state.selection).toEqual(EMPTY_SELECTION);
    });
  });

  it("queues a change made from inside a notification: every listener sees the same order", () => {
    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types });
    const first: string[] = [];
    const second: string[] = [];
    editorStore.subscribe((notification) => {
      first.push(notification.events.map((event) => event.type).join());
      if (notification.events.some((event) => event.type === "node:created")) {
        editorStore.dispatch({ type: "selection/set", nodes: ["/b"] });
        // Applied at once, notified later.
        expect(editorStore.getState().selection.nodes).toEqual(["/b"]);
      }
    });
    editorStore.subscribe((notification) => second.push(notification.events.map((event) => event.type).join()));
    create(store, "/", "b");
    expect(first).toEqual(["node:created,flag:changed,layout:changed", "selection:changed"]);
    expect(second).toEqual(first);
  });

  it("stops following and notifying after destroy", () => {
    const { store, editorStore, seen } = setup();
    const before = editorStore.getState();
    editorStore.destroy();
    create(store, "/", "b");
    expect(seen).toHaveLength(0);
    expect(editorStore.getState()).toBe(before);
  });
});

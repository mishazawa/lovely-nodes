import { createRegistry, createStore, emptyGraph, type Command, type NodeTypeRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Point } from "./geometry.js";
import { putBackBoxes } from "./history-entry.js";
import {
  EMPTY_HISTORY,
  boxesChange,
  canRedo,
  canUndo,
  deletedPositions,
  layoutChange,
  pushEntry,
  undone,
  type HistoryEntry,
  type LayoutChange,
} from "./history.js";
import type { Layout } from "./layout.js";
import { graphOf, node } from "./test/fixtures.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::source::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [{ name: "rate", type: "float", default: 25 }],
  },
]);

const createSource: Command = { type: "node/create", nodeType: "test::source::v1", parent: "/" };

function setRate(path: string, value: number): Command {
  return { type: "parm/set", path, parm: "rate", value };
}

function rename(path: string, name: string): Command {
  return { type: "node/rename", path, name };
}

const NONE = { shift: false, alt: false, cmd: false };

/** A store with one source node at `at` and an editor store over it, recording its notifications. */
function setup(at: Point = { x: 0, y: 0 }) {
  const store = createStore({ graph: emptyGraph(), types });
  store.dispatch([createSource]);
  const editorStore = createEditorStore({
    store,
    types,
    data: { layout: { "/source1": at }, boxes: {}, navigation: { network: "/", views: {} } },
  });
  const changes: EditorNotification[] = [];
  editorStore.subscribe((notification) => changes.push(notification));
  const edit = (commands: readonly Command[]) => editorStore.dispatch({ type: "graph/edit", commands });
  const moveTo = (point: Point) => editorStore.dispatch({ type: "layout/move", positions: { "/source1": point } });
  return { store, editorStore, edit, moveTo, changes, layout: () => editorStore.getState().layout };
}

function rate(store: ReturnType<typeof createStore>, path = "/source1"): unknown {
  return store.getGraph().nodes[path]?.parms["rate"];
}

describe("editor history: graph entries", () => {
  it("undoes and redoes a transaction as one step", () => {
    const { store, editorStore, edit } = setup();
    const start = store.getGraph();
    expect(editorStore.canUndo()).toBe(false);

    expect(edit([setRate("/source1", 30), setRate("/source1", 40)]).ok).toBe(true);
    const after = store.getGraph();
    expect(editorStore.canUndo()).toBe(true);

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(start);
    expect(editorStore.canUndo()).toBe(false);
    expect(editorStore.canRedo()).toBe(true);

    expect(editorStore.redo()).toBe(true);
    expect(store.getGraph()).toEqual(after);
    expect(editorStore.canRedo()).toBe(false);
  });

  it("returns false and changes nothing when there is nothing to undo or redo", () => {
    const { store, editorStore, changes } = setup();
    const start = store.getGraph();
    expect(editorStore.undo()).toBe(false);
    expect(editorStore.redo()).toBe(false);
    expect(store.getGraph()).toBe(start);
    expect(changes).toEqual([]);
  });

  it("records nothing for a refused transaction", () => {
    const { editorStore, edit } = setup();
    const result = edit([{ type: "node/delete", path: "/missing" }]);
    expect(result.ok).toBe(false);
    expect(editorStore.canUndo()).toBe(false);
  });

  it("walks a history with a rename in between back and forth to the same graphs", () => {
    const { store, editorStore, edit } = setup();
    const graphs = [store.getGraph()];
    edit([setRate("/source1", 30)]);
    graphs.push(store.getGraph());
    edit([rename("/source1", "src")]);
    graphs.push(store.getGraph());
    edit([setRate("/src", 50)]);
    graphs.push(store.getGraph());

    for (let index = graphs.length - 2; index >= 0; index--) {
      expect(editorStore.undo()).toBe(true);
      expect(store.getGraph()).toEqual(graphs[index]);
    }
    for (let index = 1; index < graphs.length; index++) {
      expect(editorStore.redo()).toBe(true);
      expect(store.getGraph()).toEqual(graphs[index]);
    }
    // Redone entries are undoable again.
    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graphs[2]);
  });

  it("redoes a create with the inverse undo returned, so the node comes back as it was", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const editorStore = createEditorStore({ store, types });
    const edit = (commands: readonly Command[]) => editorStore.dispatch({ type: "graph/edit", commands });
    edit([createSource]);
    edit([setRate("/source1", 30)]);
    const after = store.getGraph();
    editorStore.undo();
    editorStore.undo();
    expect(store.getGraph()).toEqual(emptyGraph());
    editorStore.redo();
    editorStore.redo();
    expect(store.getGraph()).toEqual(after);
  });

  it("clears redo on a new entry", () => {
    const { store, editorStore, edit } = setup();
    edit([setRate("/source1", 30)]);
    editorStore.undo();
    expect(editorStore.canRedo()).toBe(true);
    edit([setRate("/source1", 40)]);
    expect(editorStore.canRedo()).toBe(false);
    expect(editorStore.redo()).toBe(false);
    expect(rate(store)).toBe(40);
  });

  it("keeps the entry when the store refuses its inverse", () => {
    const { store, editorStore, edit } = setup();
    edit([setRate("/source1", 30)]);
    // Someone dispatches around the history and removes the node.
    store.dispatch([{ type: "node/delete", path: "/source1" }]);
    expect(editorStore.undo()).toBe(false);
    expect(editorStore.canUndo()).toBe(true);
  });

  it("forgets every entry when the scene is replaced", () => {
    const { store, editorStore, edit, changes } = setup();
    edit([setRate("/source1", 30)]);
    editorStore.undo();
    editorStore.replace(store.getGraph(), editorStore.getData());
    expect(editorStore.canUndo()).toBe(false);
    expect(editorStore.canRedo()).toBe(false);
    expect(changes.at(-1)?.events).toContainEqual({ type: "history:changed" });
  });
});

describe("editor history: layout and combined entries", () => {
  it("undoes and redoes a node move, with no store dispatch", () => {
    const { store, editorStore, moveTo, layout, changes } = setup();
    const batches: unknown[] = [];
    store.subscribe((batch) => batches.push(batch));

    moveTo({ x: 100, y: 50 });
    expect(editorStore.undo()).toBe(true);
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(editorStore.redo()).toBe(true);
    expect(layout()["/source1"]).toEqual({ x: 100, y: 50 });

    expect(batches).toEqual([]);
    expect(changes.map((change) => change.events.some((event) => event.type === "layout:changed"))).toEqual([true, true, true]);
  });

  it("undoes a graph change and its layout change as one step", () => {
    // A created node and its position (no intent takes commands and positions together).
    const { store, editorStore, layout } = setup();
    const start = store.getGraph();
    expect(editorStore.dispatch({ type: "node/add", nodeType: "test::source::v1", at: { x: 300, y: 300 } }).ok).toBe(true);
    const placed = layout()["/source2"];
    expect(placed).toBeDefined();

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(start);
    expect(editorStore.canUndo()).toBe(false);

    expect(editorStore.redo()).toBe(true);
    expect(store.getGraph().nodes["/source2"]).toBeDefined();
    expect(layout()["/source2"]).toEqual(placed);
  });

  it("keeps graph and layout entries in the order they were made", () => {
    const { store, editorStore, edit, moveTo, layout } = setup();
    moveTo({ x: 5, y: 5 });
    edit([setRate("/source1", 30)]);
    moveTo({ x: 9, y: 9 });

    editorStore.undo();
    expect(layout()["/source1"]).toEqual({ x: 5, y: 5 });
    expect(rate(store)).toBe(30);
    editorStore.undo();
    expect(rate(store)).toBe(25);
    expect(layout()["/source1"]).toEqual({ x: 5, y: 5 });
    editorStore.undo();
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(editorStore.canUndo()).toBe(false);
  });

  it("puts a deleted node back with its position in one step", () => {
    const { store, editorStore, edit, layout } = setup({ x: 40, y: 80 });
    edit([{ type: "node/delete", path: "/source1" }]);

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph().nodes["/source1"]).toBeDefined();
    expect(layout()["/source1"]).toEqual({ x: 40, y: 80 });
  });
});

describe("editor history: gestures, one entry each", () => {
  const start = (editorStore: ReturnType<typeof setup>["editorStore"]) =>
    editorStore.dispatch({ type: "parm/drag-start", path: "/source1", parm: "rate" });
  const step = (editorStore: ReturnType<typeof setup>["editorStore"], value: number) =>
    editorStore.dispatch({ type: "parm/drag-step", input: String(value) });

  it("makes N steps of a parm drag one undo step", () => {
    const { store, editorStore } = setup();
    start(editorStore);
    for (const value of [26, 27, 28, 29, 30]) step(editorStore, value);
    editorStore.dispatch({ type: "parm/drag-end" });

    expect(rate(store)).toBe(30);
    expect(editorStore.undo()).toBe(true);
    expect(rate(store)).toBe(25);
    expect(editorStore.canUndo()).toBe(false);
    expect(editorStore.redo()).toBe(true);
    expect(rate(store)).toBe(30);
  });

  it("undoes a dragged node's moves to the position before the drag", () => {
    const { editorStore, layout } = setup();
    const body = { x: 60, y: 15 };
    editorStore.dispatch({ type: "pointer/down", point: body, modifiers: NONE });
    for (const d of [1, 2, 3]) editorStore.dispatch({ type: "pointer/move", point: { x: body.x + d, y: body.y + d }, modifiers: NONE });
    editorStore.dispatch({ type: "pointer/up", point: { x: body.x + 3, y: body.y + 3 }, modifiers: NONE });
    expect(layout()["/source1"]).toEqual({ x: 3, y: 3 });

    editorStore.undo();
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    editorStore.redo();
    expect(layout()["/source1"]).toEqual({ x: 3, y: 3 });
  });

  it("starts a new entry for the next drag of the same parm", () => {
    const { store, editorStore, edit } = setup();
    start(editorStore);
    step(editorStore, 30);
    editorStore.dispatch({ type: "parm/drag-end" });
    start(editorStore);
    step(editorStore, 40);
    editorStore.dispatch({ type: "parm/drag-end" });
    edit([setRate("/source1", 50)]);

    editorStore.undo();
    expect(rate(store)).toBe(40);
    editorStore.undo();
    expect(rate(store)).toBe(30);
    editorStore.undo();
    expect(rate(store)).toBe(25);
  });

  it("a cancel takes back the drag's steps and leaves no entry", () => {
    const { store, editorStore, edit } = setup();
    edit([setRate("/source1", 30)]);
    start(editorStore);
    step(editorStore, 40);
    step(editorStore, 50);
    expect(editorStore.dispatch({ type: "gesture/cancel" }).ok).toBe(true);
    expect(rate(store)).toBe(30);
    expect(editorStore.getGesture()).toBeNull();
    editorStore.undo();
    expect(rate(store)).toBe(25);
    expect(editorStore.canUndo()).toBe(false);
  });

  it("a cancel of a drag without steps changes nothing", () => {
    const { store, editorStore, edit } = setup();
    edit([setRate("/source1", 30)]);
    start(editorStore);
    expect(editorStore.dispatch({ type: "gesture/cancel" }).ok).toBe(true);
    expect(rate(store)).toBe(30);
    editorStore.undo();
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("history (pure)", () => {
  const entry = (graph: Command[] | null, layout: LayoutChange | null = null): HistoryEntry => ({ graph, layout });

  it("pushes entries and clears redo", () => {
    const pushed = pushEntry(EMPTY_HISTORY, entry([setRate("/a", 1)]));
    expect(canUndo(pushed)).toBe(true);
    const withRedo = undone(pushed, [setRate("/a", 2)]);
    expect(canRedo(withRedo)).toBe(true);
    expect(withRedo.redo).toEqual([entry([setRate("/a", 2)])]);
    expect(canRedo(pushEntry(withRedo, entry(null)))).toBe(false);
  });

  it("boxes parts put back each side, and carry through undo", () => {
    const a = { "/": { boxes: {}, notes: {}, members: { "/a": "box1" } } };
    const b = { "/": { boxes: {}, notes: {}, members: { "/b": "box1" } } };
    const change = boxesChange(a, b);
    if (change === null) throw new Error("no change");
    const graphWithBoth = graphOf({ "/a": node("source"), "/b": node("source") });
    expect(putBackBoxes(b, change.before, graphWithBoth)).toEqual(a);
    expect(putBackBoxes(a, change.after, graphWithBoth)).toEqual(b);
    const pushed = pushEntry(EMPTY_HISTORY, { graph: null, layout: null, boxes: change });
    expect(undone(pushed, null).redo[0]?.boxes).toEqual(change);
    expect(boxesChange(a, a)).toBeNull();
    expect(boxesChange(a, b)).toEqual({
      before: { "/": { boxes: {}, notes: {}, members: { "/a": "box1", "/b": null } } },
      after: { "/": { boxes: {}, notes: {}, members: { "/a": null, "/b": "box1" } } },
    });
  });

  it("layoutChange lists the paths that moved, or null when none did", () => {
    const before: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 1, y: 1 } };
    expect(layoutChange(before, before, ["/a", "/b"])).toBeNull();
    expect(layoutChange(before, { ...before, "/a": { x: 3, y: 0 } }, ["/a"])).toEqual({
      before: { "/a": { x: 0, y: 0 } },
      after: { "/a": { x: 3, y: 0 } },
    });
    // A new node has nothing to put back on undo.
    expect(layoutChange(before, { ...before, "/c": { x: 9, y: 9 } }, ["/c"])).toEqual({
      before: {},
      after: { "/c": { x: 9, y: 9 } },
    });
  });

  it("deletedPositions keeps the deleted nodes and their descendants", () => {
    const layout: Layout = { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 }, "/network": { x: 2, y: 2 } };
    expect(deletedPositions(layout, [{ type: "node/delete", path: "/net" }])).toEqual({
      before: { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 } },
      after: { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 } },
    });
    expect(deletedPositions(layout, [setRate("/net", 1)])).toBeNull();
  });
});

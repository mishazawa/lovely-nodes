import { createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { BoxesAndNotes } from "./boxes-notes.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import { initialEditorState } from "./editor-state.js";
import { intentStep } from "./intent-steps.js";
import type { Intent } from "./intents.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

const boxes: BoxesAndNotes = {
  "/": {
    boxes: { box1: { rect: { x: -50, y: -50, width: 400, height: 300 }, title: "box", colour: "#5b6573", collapsed: false } },
    notes: { note1: { rect: { x: 500, y: 0, width: 160, height: 80 }, text: "hello", colour: "#5b6573", collapsed: false, box: null } },
    members: {},
  },
};

/** `/src` → `/f`, and `/net` holding `/net/a`. */
function sample(): Graph {
  return graphOf(
    { "/src": node("source"), "/f": node("filter", { display: true }), "/net": subnet(), "/net/a": node("source") },
    [wire("/src", "/f")],
  );
}

function setup() {
  const store = createStore({ graph: sample(), types });
  const editorStore = createEditorStore({ store, types, data: { layout: {}, boxes, navigation: { network: "/", views: {} } } });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  const run = (intent: Intent) => editorStore.dispatch(intent);
  const canUndo = (): boolean => editorStore.canUndo();
  return { store, editorStore, seen, run, canUndo, state: () => editorStore.getState() };
}

const at = { x: 10, y: 20 };

describe("overlay steps (pure)", () => {
  const graph = sample();
  const state = { ...initialEditorState(graph, { layout: {}, boxes, navigation: { network: "/", views: {} } }), selection: selectNodes(["/src", "/f"]) };
  const input = { state, graph, types };

  it("opens each overlay without a transaction", () => {
    expect(intentStep(input, { type: "overlay/tab-menu", at })).toEqual({
      state: { ...state, overlay: { type: "tab-menu", at } },
      transaction: null,
      message: null,
    });
    const target = { type: "note", id: "note1" } as const;
    expect(intentStep(input, { type: "overlay/text-editor", target }).state.overlay).toEqual({ type: "text-editor", target });
  });

  it("a node menu on a selected node keeps the selection and makes it current; on another node selects only it", () => {
    const kept = intentStep(input, { type: "overlay/node-menu", path: "/src", at });
    expect(kept.state.overlay).toEqual({ type: "node-menu", path: "/src", at });
    expect([...kept.state.selection.nodes].sort()).toEqual(["/f", "/src"]);
    expect(kept.state.selection.current).toBe("/src");
    const only = intentStep({ ...input, state: { ...state, selection: selectNode("/f") } }, { type: "overlay/node-menu", path: "/net", at });
    expect(only.state.selection).toEqual(selectNode("/net"));
  });

  it("refuses a node or item that is not in the current network", () => {
    expect(intentStep(input, { type: "overlay/node-menu", path: "/net/a", at }).message).not.toBeNull();
    expect(intentStep(input, { type: "overlay/node-menu", path: "/nope", at }).state).toBe(state);
    expect(intentStep(input, { type: "overlay/text-editor", target: { type: "node-name", path: "/net/a" } }).message).not.toBeNull();
    expect(intentStep(input, { type: "overlay/text-editor", target: { type: "box", id: "note1" } }).message).not.toBeNull();
    expect(intentStep(input, { type: "overlay/text-editor", target: { type: "box", id: "box1" } }).message).toBeNull();
  });

  it("close with nothing open does nothing", () => {
    expect(intentStep(input, { type: "overlay/close" })).toEqual({ state, transaction: null, message: null });
  });
});

describe("overlays through the editor store", () => {
  it("opening one overlay closes another; each change is overlay:changed and no history entry", () => {
    const t = setup();
    t.run({ type: "overlay/tab-menu", at });
    expect(t.state().overlay).toEqual({ type: "tab-menu", at });
    expect(t.seen.at(-1)?.events).toEqual([{ type: "overlay:changed" }]);
    t.run({ type: "overlay/text-editor", target: { type: "node-name", path: "/f" } });
    expect(t.state().overlay).toEqual({ type: "text-editor", target: { type: "node-name", path: "/f" } });
    t.run({ type: "overlay/node-menu", path: "/src", at });
    expect(t.state().overlay).toEqual({ type: "node-menu", path: "/src", at });
    expect(t.seen.at(-1)?.events).toEqual([{ type: "selection:changed" }, { type: "overlay:changed" }]);
    t.run({ type: "overlay/close" });
    expect(t.state().overlay).toBeNull();
    expect(t.canUndo()).toBe(false);
  });

  it("the same overlay again, or close with nothing open, notifies nothing", () => {
    const t = setup();
    t.run({ type: "overlay/tab-menu", at });
    const count = t.seen.length;
    t.run({ type: "overlay/tab-menu", at: { ...at } });
    t.run({ type: "overlay/close" });
    t.run({ type: "overlay/close" });
    expect(t.seen.length).toBe(count + 1);
  });

  it("a node deleted from outside closes its menu", () => {
    const t = setup();
    t.run({ type: "overlay/node-menu", path: "/f", at });
    t.store.dispatch([{ type: "node/delete", path: "/f" }]);
    expect(t.state().overlay).toBeNull();
    expect(t.seen.at(-1)?.events).toContainEqual({ type: "overlay:changed" });
  });

  it("a rename from outside re-points a rename editor", () => {
    const t = setup();
    t.run({ type: "overlay/text-editor", target: { type: "node-name", path: "/f" } });
    t.store.dispatch([{ type: "node/rename", path: "/f", name: "blur" }]);
    expect(t.state().overlay).toEqual({ type: "text-editor", target: { type: "node-name", path: "/blur" } });
  });

  it("node/add from the Tab menu closes it and is one entry", () => {
    const t = setup();
    t.run({ type: "overlay/tab-menu", at });
    const result = t.run({ type: "node/add", nodeType: "test::source::v1", at });
    expect(result.ok).toBe(true);
    expect(t.state().overlay).toBeNull();
    expect(t.canUndo()).toBe(true);
    expect(t.seen.at(-1)?.events).toContainEqual({ type: "overlay:changed" });
    t.editorStore.undo();
    expect(t.canUndo()).toBe(false);
    expect(Object.keys(t.store.getGraph().nodes)).toHaveLength(4);
    expect(t.state().overlay).toBeNull();
  });

  it("item/set-text from a note's editor closes it", () => {
    const t = setup();
    t.run({ type: "overlay/text-editor", target: { type: "note", id: "note1" } });
    t.run({ type: "item/set-text", id: "note1", text: "bye" });
    expect(t.state().overlay).toBeNull();
    expect(t.state().boxes["/"]?.notes["note1"]?.text).toBe("bye");
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
  });

  it("navigating closes what is open", () => {
    const t = setup();
    t.run({ type: "overlay/tab-menu", at });
    t.run({ type: "network/enter", path: "/net" });
    expect(t.state().overlay).toBeNull();
    t.run({ type: "overlay/node-menu", path: "/net/a", at });
    t.run({ type: "network/up" });
    expect(t.state().overlay).toBeNull();
  });
});

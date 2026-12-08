import { createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { EditorData } from "./editor-section.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Intent } from "./intents.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

/** Node colours (ADR 0033) through the editor store: intents, history, follow, save. */

/** `/src` → `/f`, and `/net` holding `/net/a`. */
function sample(): Graph {
  return graphOf(
    {
      "/src": node("source"),
      "/f": node("filter", { display: true }),
      "/net": subnet(),
      "/net/a": node("source", { display: true }),
    },
    [wire("/src", "/f")],
  );
}

const layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/net": { x: 300, y: 0 }, "/net/a": { x: 0, y: 0 } };
const RED = "#7a3b3b";
const BLUE = "#35587f";

function setup(data: Partial<EditorData> = {}) {
  const store = createStore({ graph: sample(), types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes: {}, navigation: { network: "/", views: {} }, ...data } });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  const run = (intent: Intent) => editorStore.dispatch(intent);
  const select = (...paths: string[]) => editorStore.dispatch({ type: "selection/set", nodes: paths });
  return { store, editorStore, seen, run, select, appearance: () => editorStore.getState().appearance };
}

describe("node colours through the editor store (ADR 0033)", () => {
  it("selection/colour colours every selected node as one entry, with appearance:changed; undo and redo take it back and forth", () => {
    const t = setup();
    t.select("/src", "/f");
    expect(t.run({ type: "selection/colour", colour: RED })).toEqual({ ok: true, message: null });
    expect(t.appearance()).toEqual({ "/src": { colour: RED }, "/f": { colour: RED } });
    expect(t.seen.at(-1)?.events).toContainEqual({ type: "appearance:changed", paths: ["/f", "/src"] });
    expect(t.editorStore.getData().appearance).toEqual(t.appearance());
    expect(t.store.getGraph()).toEqual(sample());
    expect(t.editorStore.undo()).toBe(true);
    expect(t.appearance()).toEqual({});
    expect(t.editorStore.redo()).toBe(true);
    expect(t.appearance()).toEqual({ "/src": { colour: RED }, "/f": { colour: RED } });
  });

  it("null takes a node's own colour away; a pick that changes nothing makes no entry", () => {
    const t = setup({ appearance: { "/f": { colour: RED } } });
    t.select("/f");
    t.run({ type: "selection/colour", colour: RED });
    expect(t.editorStore.canUndo()).toBe(false);
    t.run({ type: "selection/colour", colour: null });
    expect(t.appearance()).toEqual({});
    expect(t.editorStore.undo()).toBe(true);
    expect(t.appearance()).toEqual({ "/f": { colour: RED } });
  });

  it("the palette overlay opens only with nodes selected, and a pick closes it in the same step", () => {
    const t = setup();
    const refused = t.run({ type: "overlay/colour-palette", at: { x: 5, y: 5 } });
    expect(refused.ok).toBe(false);
    expect(t.editorStore.getState().overlay).toBeNull();
    t.select("/f");
    t.run({ type: "overlay/colour-palette", at: { x: 5, y: 5 } });
    expect(t.editorStore.getState().overlay).toEqual({ type: "colour-palette", at: { x: 5, y: 5 } });
    t.run({ type: "selection/colour", colour: BLUE });
    expect(t.editorStore.getState().overlay).toBeNull();
    expect(t.appearance()).toEqual({ "/f": { colour: BLUE } });
  });

  it("follows a rename of the node and of its subnet", () => {
    const t = setup({ appearance: { "/f": { colour: RED }, "/net/a": { colour: BLUE } } });
    t.run({ type: "node/rename", path: "/f", name: "grade" });
    t.run({ type: "node/rename", path: "/net", name: "inner" });
    expect(t.appearance()).toEqual({ "/grade": { colour: RED }, "/inner/a": { colour: BLUE } });
    t.editorStore.undo();
    t.editorStore.undo();
    expect(t.appearance()).toEqual({ "/f": { colour: RED }, "/net/a": { colour: BLUE } });
  });

  it("a delete drops the colour and its undo puts it back; a new node at the same path starts plain", () => {
    const t = setup({ appearance: { "/f": { colour: RED } } });
    t.select("/f");
    t.run({ type: "selection/delete" });
    expect(t.appearance()).toEqual({});
    t.editorStore.undo();
    expect(t.appearance()).toEqual({ "/f": { colour: RED } });
    t.editorStore.redo();
    t.run({ type: "graph/edit", commands: [{ type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "f" }] });
    expect(t.store.getGraph().nodes["/f"]).toBeDefined();
    expect(t.appearance()).toEqual({});
  });

  it("deleting a coloured subnet drops its children's colours too; undo brings all back", () => {
    const t = setup({ appearance: { "/net": { colour: RED }, "/net/a": { colour: BLUE } } });
    t.select("/net");
    t.run({ type: "selection/delete" });
    expect(t.appearance()).toEqual({});
    t.editorStore.undo();
    expect(t.appearance()).toEqual({ "/net": { colour: RED }, "/net/a": { colour: BLUE } });
  });

  it("a foreign rename moves the colours in the history too, so undo puts them back under the new path", () => {
    const t = setup();
    t.select("/f");
    t.run({ type: "selection/colour", colour: RED });
    t.store.dispatch([{ type: "node/rename", path: "/f", name: "g" }]);
    expect(t.appearance()).toEqual({ "/g": { colour: RED } });
    t.editorStore.undo();
    expect(t.appearance()).toEqual({});
    t.editorStore.redo();
    expect(t.appearance()).toEqual({ "/g": { colour: RED } });
  });

  it("the scene draws the node's own colour, else its type's", () => {
    const coloured = { ...types, "test::source::v1": { ...types["test::source::v1"]!, colour: BLUE } };
    const store = createStore({ graph: sample(), types: coloured });
    const editorStore = createEditorStore({
      store,
      types: coloured,
      data: { layout, boxes: {}, appearance: { "/f": { colour: RED } }, navigation: { network: "/", views: {} } },
    });
    const colours = Object.fromEntries(editorStore.getScene().nodes.map((each) => [each.path, each.colour]));
    expect(colours).toEqual({ "/src": BLUE, "/f": RED, "/net": null });
    editorStore.dispatch({ type: "selection/set", nodes: ["/src"] });
    editorStore.dispatch({ type: "selection/colour", colour: RED });
    expect(editorStore.getScene().nodes.find((each) => each.path === "/src")?.colour).toBe(RED);
  });
});

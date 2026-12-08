import { DOT_TYPE, createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { EditorData } from "./editor-section.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Intent } from "./intents.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

/** Node shapes (ADR 0034) through the editor store: intents, history, follow, scene. */

/** `/src` → `/dot` → `/f`, and `/net`. */
function sample(): Graph {
  return graphOf(
    {
      "/src": node("source"),
      "/dot": { type: DOT_TYPE, parms: {}, flags: {} },
      "/f": node("filter", { display: true }),
      "/net": subnet(),
    },
    [wire("/src", "/dot"), wire("/dot", "/f")],
  );
}

const layout = { "/src": { x: 0, y: 0 }, "/dot": { x: 0, y: 50 }, "/f": { x: 0, y: 100 }, "/net": { x: 300, y: 0 } };
const RED = "#7a3b3b";

function setup(data: Partial<EditorData> = {}) {
  const store = createStore({ graph: sample(), types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes: {}, navigation: { network: "/", views: {} }, ...data } });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  const run = (intent: Intent) => editorStore.dispatch(intent);
  const select = (...paths: string[]) => editorStore.dispatch({ type: "selection/set", nodes: paths });
  return { store, editorStore, seen, run, select, appearance: () => editorStore.getState().appearance };
}

describe("node shapes through the editor store (ADR 0034)", () => {
  it("selection/shape shapes every selected node but dots as one entry, keeping its colour; undo and redo take it back and forth", () => {
    const t = setup({ appearance: { "/f": { colour: RED } } });
    t.select("/src", "/dot", "/f");
    expect(t.run({ type: "selection/shape", shape: "hexagon" })).toEqual({ ok: true, message: null });
    expect(t.appearance()).toEqual({ "/src": { shape: "hexagon" }, "/f": { colour: RED, shape: "hexagon" } });
    expect(t.seen.at(-1)?.events).toContainEqual({ type: "appearance:changed", paths: ["/f", "/src"] });
    expect(t.store.getGraph()).toEqual(sample());
    expect(t.editorStore.undo()).toBe(true);
    expect(t.appearance()).toEqual({ "/f": { colour: RED } });
    expect(t.editorStore.redo()).toBe(true);
    expect(t.appearance()).toEqual({ "/src": { shape: "hexagon" }, "/f": { colour: RED, shape: "hexagon" } });
  });

  it("null takes a node's own shape away; a pick that changes nothing makes no entry", () => {
    const t = setup({ appearance: { "/f": { shape: "pill" } } });
    t.select("/f");
    t.run({ type: "selection/shape", shape: "pill" });
    expect(t.editorStore.canUndo()).toBe(false);
    t.run({ type: "selection/shape", shape: null });
    expect(t.appearance()).toEqual({});
    expect(t.editorStore.undo()).toBe(true);
    expect(t.appearance()).toEqual({ "/f": { shape: "pill" } });
  });

  it("the palette overlay opens only with a box selected (a dot alone is refused), and a pick closes it in the same step", () => {
    const t = setup();
    expect(t.run({ type: "overlay/shape-palette", at: { x: 5, y: 5 } }).ok).toBe(false);
    t.select("/dot");
    expect(t.run({ type: "overlay/shape-palette", at: { x: 5, y: 5 } }).ok).toBe(false);
    expect(t.editorStore.getState().overlay).toBeNull();
    t.select("/f");
    t.run({ type: "overlay/shape-palette", at: { x: 5, y: 5 } });
    expect(t.editorStore.getState().overlay).toEqual({ type: "shape-palette", at: { x: 5, y: 5 } });
    t.run({ type: "selection/shape", shape: "arrow-down" });
    expect(t.editorStore.getState().overlay).toBeNull();
    expect(t.appearance()).toEqual({ "/f": { shape: "arrow-down" } });
  });

  it("follows a rename, and a delete drops the shape until undo", () => {
    const t = setup({ appearance: { "/f": { shape: "pill" } } });
    t.run({ type: "node/rename", path: "/f", name: "grade" });
    expect(t.appearance()).toEqual({ "/grade": { shape: "pill" } });
    t.select("/grade");
    t.run({ type: "selection/delete" });
    expect(t.appearance()).toEqual({});
    t.editorStore.undo();
    expect(t.appearance()).toEqual({ "/grade": { shape: "pill" } });
  });

  it("the scene draws the node's own shape, else its type's, else a rectangle; boxes, ports and flags stay where they were", () => {
    const shaped = { ...types, "test::source::v1": { ...types["test::source::v1"]!, shape: "funnel-down" as const } };
    const store = createStore({ graph: sample(), types: shaped });
    const editorStore = createEditorStore({
      store,
      types: shaped,
      data: { layout, boxes: {}, appearance: { "/f": { shape: "hexagon" } }, navigation: { network: "/", views: {} } },
    });
    const outlines = Object.fromEntries(editorStore.getScene().nodes.map((each) => [each.path, each.outline]));
    expect(outlines).toEqual({ "/src": "funnel-down", "/dot": "rectangle", "/f": "hexagon", "/net": "rectangle" });
    const before = editorStore.getScene().nodes.find((each) => each.path === "/src");
    editorStore.dispatch({ type: "selection/set", nodes: ["/src"] });
    editorStore.dispatch({ type: "selection/shape", shape: "pill" });
    const after = editorStore.getScene().nodes.find((each) => each.path === "/src");
    expect(after?.outline).toBe("pill");
    expect(after?.box).toEqual(before?.box);
    expect(after?.outputs).toEqual(before?.outputs);
    expect(after?.displayFlag).toEqual(before?.displayFlag);
  });
});

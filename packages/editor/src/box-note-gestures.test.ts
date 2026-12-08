import { createStore, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes } from "./box-note-edits.js";
import { BOX_COLOURS, EMPTY_BOXES_AND_NOTES, itemsIn, type BoxesAndNotes } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import type { Point } from "./geometry.js";
import type { Intent, PointerModifiers } from "./intents.js";
import { matchKey, resolveKeymap, type KeyPress } from "./keymap.js";
import type { Layout } from "./layout.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";

/*
 *   /src (0,0)          /g (400,0)
 *      |
 *   /f (0,100)
 */
const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }), "/g": node("source") }, [wire("/src", "/f")]);
const layout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/g": { x: 400, y: 0 } };

/** box1 around /src and /f spans x -20…170, y -42…150; its title bar is y -42…-20. */
const boxed = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/src", "/f"], layout, { x: 0, y: 0 }).data;
const at = {
  title: { x: 60, y: -31 },
  body: { x: -10, y: 60 },
  collapse: { x: -9, y: -31 },
  colour: { x: 159, y: -31 },
  node: (point: Point): Point => ({ x: point.x + 60, y: point.y + 15 }),
};

const key = (k: string, shift = false): KeyPress => ({ key: k, meta: false, ctrl: false, shift });
const keymap = resolveKeymap({}, "mac");

const NONE: PointerModifiers = { shift: false, alt: false, cmd: false };

/**
 * A store and an editor store over it, driven the way the network view drives
 * it: pointer input and keymap actions as intents. Each gesture or key is one
 * entry; positions, boxes and notes are the editor store's.
 */
function editor(startBoxes: BoxesAndNotes = boxed, start: Graph = graph) {
  const store = createStore({ graph: start, types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes: startBoxes, navigation: { network: "/", views: {} } } });
  const run = (intent: Intent) => editorStore.dispatch(intent);

  /** Press at `from`, drag to `to` (when given) and release. */
  function drag(from: Point, to: Point | null = null): void {
    run({ type: "pointer/down", point: from, modifiers: NONE });
    if (to !== null) run({ type: "pointer/move", point: to, modifiers: NONE });
    run({ type: "pointer/up", point: to ?? from, modifiers: NONE });
  }

  /** A key with the pointer at `pointer`, through the keymap, as the network view sends it. */
  function press(k: KeyPress, pointer: Point = { x: 0, y: 0 }): void {
    const action = matchKey(k, keymap);
    if (action === "networkBox") run({ type: "box/create", at: pointer });
    else if (action === "stickyNote") run({ type: "note/create", at: pointer });
    else if (action === "delete") run({ type: "selection/delete" });
    else throw new Error("unexpected key action " + String(action));
  }

  return {
    store,
    editorStore,
    drag,
    press,
    dispatch: (commands: readonly Command[]) => expect(run({ type: "graph/edit", commands }).ok).toBe(true),
    select: (paths: readonly string[]) => run({ type: "selection/set", nodes: paths }),
    setText: (id: string, text: string) => run({ type: "item/set-text", id, text }),
    boxes: () => editorStore.getState().boxes,
    items: () => itemsIn(editorStore.getState().boxes, "/"),
    layout: () => editorStore.getState().layout,
    state: () => ({ selection: editorStore.getState().selection, item: editorStore.getState().selectedItem }),
    undo: () => editorStore.undo(),
    redo: () => editorStore.redo(),
    canUndo: () => editorStore.canUndo(),
  };
}

describe("box and note gestures, each one undo step", () => {
  it("Shift+O boxes the selected nodes; undo removes the box, redo brings it back", () => {
    const view = editor(EMPTY_BOXES_AND_NOTES);
    view.select(["/src", "/f"]);
    view.press(key("O", true));
    expect(view.boxes()).toEqual(boxed);
    view.undo();
    expect(view.boxes()).toEqual(EMPTY_BOXES_AND_NOTES);
    expect(view.canUndo()).toBe(false);
    view.redo();
    expect(view.boxes()).toEqual(boxed);
  });

  it("a node dropped inside a box joins it and the box grows; undo puts node, membership and size back", () => {
    const view = editor();
    const before = view.boxes();
    view.drag(at.node(layout["/g"] ?? { x: 0, y: 0 }), { x: 100, y: 75 });
    expect(view.items().members["/g"]).toBe("box1");
    expect(view.items().boxes["box1"]?.rect.width).toBeGreaterThan(itemsIn(before, "/").boxes["box1"]?.rect.width ?? 0);
    view.undo();
    expect(view.boxes()).toEqual(before);
    expect(view.layout()["/g"]).toEqual({ x: 400, y: 0 });
    expect(view.canUndo()).toBe(false);
  });

  it("a node dragged out of its box leaves it; undo puts it back in", () => {
    const view = editor();
    view.drag(at.node(layout["/f"] ?? { x: 0, y: 0 }), { x: 700, y: 500 });
    expect(view.items().members).toEqual({ "/src": "box1" });
    view.undo();
    expect(view.items().members).toEqual({ "/src": "box1", "/f": "box1" });
    expect(view.layout()["/f"]).toEqual({ x: 0, y: 100 });
  });

  it("dragging a box by its title or body moves its nodes and notes; undo moves them all back", () => {
    const view = editor();
    view.press(key("P", true), { x: 10, y: 40 });
    expect(view.items().notes["note1"]?.box).toBe("box1");
    const noted = view.items().boxes["box1"]?.rect;
    view.drag(at.title, { x: at.title.x + 100, y: at.title.y + 50 });
    expect(view.state().item).toEqual({ type: "box", id: "box1" });
    expect(view.layout()["/src"]).toEqual({ x: 100, y: 50 });
    expect(view.layout()["/f"]).toEqual({ x: 100, y: 150 });
    expect(view.layout()["/g"]).toEqual({ x: 400, y: 0 });
    expect(view.items().notes["note1"]?.rect).toMatchObject({ x: 110, y: 90 });
    view.undo();
    expect(view.layout()["/src"]).toEqual({ x: 0, y: 0 });
    expect(view.items().notes["note1"]?.rect).toMatchObject({ x: 10, y: 40 });
    expect(view.items().boxes["box1"]?.rect).toEqual(noted);
    // The body (padding around the nodes) grabs the box too.
    view.drag(at.body, { x: at.body.x - 10, y: at.body.y });
    expect(view.layout()["/f"]).toEqual({ x: -10, y: 100 });
    expect(view.items().boxes["box1"]?.rect.x).toBe((noted?.x ?? 0) - 10);
    // Two entries before the body drag: the note and the title drag, of which one was undone.
    view.undo();
    view.undo();
    expect(view.items().notes).toEqual({});
    expect(view.canUndo()).toBe(false);
  });

  it("the collapse toggle collapses the box (its nodes leave the selection); undo expands it", () => {
    const view = editor();
    view.select(["/src", "/g"]);
    view.drag(at.collapse);
    expect(view.items().boxes["box1"]?.collapsed).toBe(true);
    expect(view.state().selection.nodes).toEqual(["/g"]);
    view.undo();
    expect(view.items().boxes["box1"]?.collapsed).toBe(false);
    expect(view.canUndo()).toBe(false);
  });

  it("the swatch moves to the next colour; undo restores the colour", () => {
    const view = editor();
    view.drag(at.colour);
    expect(view.items().boxes["box1"]?.colour).toBe(BOX_COLOURS[1]);
    view.undo();
    expect(view.items().boxes["box1"]?.colour).toBe(BOX_COLOURS[0]);
  });

  it("Delete removes the selected box and keeps its nodes; undo brings the box and its members back", () => {
    const view = editor();
    view.drag(at.title);
    view.press(key("Delete"));
    expect(view.items().boxes).toEqual({});
    expect(Object.keys(view.store.getGraph().nodes).sort()).toEqual(["/f", "/g", "/src"]);
    view.undo();
    expect(view.boxes()).toEqual(boxed);
    expect(view.canUndo()).toBe(false);
  });

  it("Shift+P makes a selected note; dragged into a box it joins; each step undoes alone", () => {
    const view = editor();
    view.press(key("P", true), { x: 600, y: 300 });
    expect(view.state().item).toEqual({ type: "note", id: "note1" });
    view.drag({ x: 650, y: 350 }, { x: 50, y: 50 });
    expect(view.items().notes["note1"]?.box).toBe("box1");
    view.undo();
    expect(view.items().notes["note1"]).toMatchObject({ box: null, rect: { x: 600, y: 300 } });
    view.undo();
    expect(view.items().notes).toEqual({});
    expect(view.canUndo()).toBe(false);
  });

  it("a note resized by its corner handle undoes to its old size", () => {
    const view = editor(EMPTY_BOXES_AND_NOTES);
    view.press(key("P", true), { x: 0, y: 0 });
    view.drag({ x: 195, y: 95 }, { x: 255, y: 135 });
    expect(view.items().notes["note1"]?.rect).toEqual({ x: 0, y: 0, width: 260, height: 140 });
    view.undo();
    expect(view.items().notes["note1"]?.rect).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it("a title edit is one entry", () => {
    const view = editor();
    view.setText("box1", "sources");
    expect(view.items().boxes["box1"]?.title).toBe("sources");
    view.undo();
    expect(view.items().boxes["box1"]?.title).toBe("");
  });
});

describe("boxes follow graph changes through undo and redo", () => {
  it("deleting a member drops its membership; undo restores it, redo drops it again", () => {
    const view = editor();
    view.dispatch([{ type: "node/delete", path: "/f" }]);
    expect(view.items().members).toEqual({ "/src": "box1" });
    view.undo();
    expect(view.items().members).toEqual({ "/src": "box1", "/f": "box1" });
    view.redo();
    expect(view.items().members).toEqual({ "/src": "box1" });
  });

  it("renaming a member re-keys it, and undoing the rename keys it back", () => {
    const view = editor();
    // A graph change with no boxes part of its own.
    view.dispatch([{ type: "node/rename", path: "/f", name: "blur" }]);
    expect(view.items().members).toEqual({ "/src": "box1", "/blur": "box1" });
    view.undo();
    expect(view.items().members).toEqual({ "/src": "box1", "/f": "box1" });
  });
});

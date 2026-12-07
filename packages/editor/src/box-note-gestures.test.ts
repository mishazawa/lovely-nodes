import { createStore, validate, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes, setItemText } from "./box-note-edits.js";
import { boxNoteKeyAction } from "./box-note-gestures.js";
import { BOX_COLOURS, EMPTY_BOXES_AND_NOTES, itemsIn, type BoxesAndNotes } from "./boxes-notes.js";
import { followBoxesAndNotesEvents } from "./boxes-notes-follow.js";
import { putBackBoxes } from "./history-entry.js";
import { historyOver } from "./test/history-over.js";
import type { Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import { boxesChange, deletedPositions, layoutChange, restorePositions } from "./history.js";
import { matchKey, resolveKeymap, type KeyPress } from "./keymap.js";
import { followLayoutEvents, type Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene } from "./scene.js";
import { selectNodes } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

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

/**
 * A store, the editor history and the state the network view keeps (layout,
 * boxes and notes, gesture), wired up the way the view wires them: events are
 * followed, undo and redo restore, each gesture is recorded as one entry.
 */
function editor(startBoxes: BoxesAndNotes = boxed, start: Graph = graph) {
  const store = createStore({ graph: start, types });
  const history = historyOver(store, types);
  let positions: Layout = layout;
  let boxes = startBoxes;
  let state: GestureState = IDLE;
  store.subscribe((batch) => {
    positions = followLayoutEvents(positions, batch.events);
    boxes = followBoxesAndNotesEvents(boxes, batch.events);
  });
  history.subscribe((change) => {
    if (change.kind !== "undo" && change.kind !== "redo") return;
    positions = restorePositions(positions, change.positions);
    if (change.boxes !== undefined) boxes = putBackBoxes(boxes, change.boxes, store.getGraph());
  });

  function context(): GestureContext {
    const graphNow = store.getGraph();
    const drawn = scene({
      graph: graphNow,
      types,
      layout: positions,
      view: initialView(),
      selection: state.selection,
      problems: validate(graphNow, types),
      boxes,
      selectedItem: state.item ?? null,
    });
    return { graph: graphNow, scene: drawn, layout: positions, boxes };
  }

  function apply(result: GestureResult): void {
    state = result.state;
    positions = result.layout;
    if (result.boxes !== undefined) boxes = result.boxes;
    if (result.transaction !== null) dispatch(result.transaction);
  }

  function dispatch(commands: readonly Command[]): void {
    const before = boxes;
    const result = history.dispatch(commands, deletedPositions(positions, commands), () => boxesChange(before, boxes));
    expect(result.ok).toBe(true);
  }

  /** Press at `from`, drag to `to` (when given) and release, recording as the view does. */
  function drag(from: Point, to: Point | null = null): void {
    const atPress = boxes;
    apply(pointerDown(state, context(), from, NO_MODIFIERS));
    if (state.drag === null) {
      history.record(null, boxesChange(atPress, boxes));
      return;
    }
    const held = state.drag;
    if (to !== null) apply(pointerMove(state, context(), to));
    apply(pointerUp(state, context(), to ?? from));
    if (held.kind === "nodes") history.record(layoutChange(held.start, positions, held.paths), boxesChange(atPress, boxes));
    if (held.kind === "item") history.record(layoutChange(held.start, positions, Object.keys(held.start)), boxesChange(held.startBoxes, boxes));
  }

  function press(k: KeyPress, pointer: Point = { x: 0, y: 0 }): void {
    const result = boxNoteKeyAction(matchKey(k, keymap), { selection: state.selection, item: state.item ?? null, boxes, layout: positions, network: "/", at: pointer });
    if (result === null) return;
    history.record(null, boxesChange(boxes, result.boxes));
    boxes = result.boxes;
    state = { ...state, item: result.item };
  }

  return {
    store,
    history,
    drag,
    press,
    dispatch,
    select: (paths: readonly string[]) => {
      state = { selection: selectNodes(paths, null), drag: null };
    },
    edit: (next: BoxesAndNotes) => {
      history.record(null, boxesChange(boxes, next));
      boxes = next;
    },
    boxes: () => boxes,
    items: () => itemsIn(boxes, "/"),
    layout: () => positions,
    state: () => state,
    entries: () => history.getHistory().undo.length,
  };
}

describe("box and note gestures, each one undo step", () => {
  it("Shift+O boxes the selected nodes; undo removes the box, redo brings it back", () => {
    const view = editor(EMPTY_BOXES_AND_NOTES);
    view.select(["/src", "/f"]);
    view.press(key("O", true));
    expect(view.boxes()).toEqual(boxed);
    expect(view.entries()).toBe(1);
    view.history.undo();
    expect(view.boxes()).toEqual(EMPTY_BOXES_AND_NOTES);
    view.history.redo();
    expect(view.boxes()).toEqual(boxed);
  });

  it("a node dropped inside a box joins it and the box grows; undo puts node, membership and size back", () => {
    const view = editor();
    const before = view.boxes();
    view.drag(at.node(layout["/g"] ?? { x: 0, y: 0 }), { x: 100, y: 75 });
    expect(view.items().members["/g"]).toBe("box1");
    expect(view.items().boxes["box1"]?.rect.width).toBeGreaterThan(itemsIn(before, "/").boxes["box1"]?.rect.width ?? 0);
    expect(view.entries()).toBe(1);
    view.history.undo();
    expect(view.boxes()).toEqual(before);
    expect(view.layout()["/g"]).toEqual({ x: 400, y: 0 });
  });

  it("a node dragged out of its box leaves it; undo puts it back in", () => {
    const view = editor();
    view.drag(at.node(layout["/f"] ?? { x: 0, y: 0 }), { x: 700, y: 500 });
    expect(view.items().members).toEqual({ "/src": "box1" });
    view.history.undo();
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
    expect(view.entries()).toBe(2);
    view.history.undo();
    expect(view.layout()["/src"]).toEqual({ x: 0, y: 0 });
    expect(view.items().notes["note1"]?.rect).toMatchObject({ x: 10, y: 40 });
    expect(view.items().boxes["box1"]?.rect).toEqual(noted);
    // The body (padding around the nodes) grabs the box too.
    view.drag(at.body, { x: at.body.x - 10, y: at.body.y });
    expect(view.layout()["/f"]).toEqual({ x: -10, y: 100 });
    expect(view.items().boxes["box1"]?.rect.x).toBe((noted?.x ?? 0) - 10);
  });

  it("the collapse toggle collapses the box (its nodes leave the selection); undo expands it", () => {
    const view = editor();
    view.select(["/src", "/g"]);
    view.drag(at.collapse);
    expect(view.items().boxes["box1"]?.collapsed).toBe(true);
    expect(view.state().selection.nodes).toEqual(["/g"]);
    expect(view.entries()).toBe(1);
    view.history.undo();
    expect(view.items().boxes["box1"]?.collapsed).toBe(false);
  });

  it("the swatch moves to the next colour; undo restores the colour", () => {
    const view = editor();
    view.drag(at.colour);
    expect(view.items().boxes["box1"]?.colour).toBe(BOX_COLOURS[1]);
    view.history.undo();
    expect(view.items().boxes["box1"]?.colour).toBe(BOX_COLOURS[0]);
  });

  it("Delete removes the selected box and keeps its nodes; undo brings the box and its members back", () => {
    const view = editor();
    view.drag(at.title);
    view.press(key("Delete"));
    expect(view.items().boxes).toEqual({});
    expect(Object.keys(view.store.getGraph().nodes).sort()).toEqual(["/f", "/g", "/src"]);
    expect(view.entries()).toBe(1);
    view.history.undo();
    expect(view.boxes()).toEqual(boxed);
  });

  it("Shift+P makes a selected note; dragged into a box it joins; each step undoes alone", () => {
    const view = editor();
    view.press(key("P", true), { x: 600, y: 300 });
    expect(view.state().item).toEqual({ type: "note", id: "note1" });
    view.drag({ x: 650, y: 350 }, { x: 50, y: 50 });
    expect(view.items().notes["note1"]?.box).toBe("box1");
    expect(view.entries()).toBe(2);
    view.history.undo();
    expect(view.items().notes["note1"]).toMatchObject({ box: null, rect: { x: 600, y: 300 } });
    view.history.undo();
    expect(view.items().notes).toEqual({});
  });

  it("a note resized by its corner handle undoes to its old size", () => {
    const view = editor(EMPTY_BOXES_AND_NOTES);
    view.press(key("P", true), { x: 0, y: 0 });
    view.drag({ x: 195, y: 95 }, { x: 255, y: 135 });
    expect(view.items().notes["note1"]?.rect).toEqual({ x: 0, y: 0, width: 260, height: 140 });
    view.history.undo();
    expect(view.items().notes["note1"]?.rect).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it("a title edit is one entry", () => {
    const view = editor();
    view.edit(setItemText(view.boxes(), "/", { type: "box", id: "box1" }, "sources"));
    expect(view.items().boxes["box1"]?.title).toBe("sources");
    view.history.undo();
    expect(view.items().boxes["box1"]?.title).toBe("");
  });
});

describe("boxes follow graph changes through undo and redo", () => {
  it("deleting a member drops its membership; undo restores it, redo drops it again", () => {
    const view = editor();
    view.dispatch([{ type: "node/delete", path: "/f" }]);
    expect(view.items().members).toEqual({ "/src": "box1" });
    view.history.undo();
    expect(view.items().members).toEqual({ "/src": "box1", "/f": "box1" });
    view.history.redo();
    expect(view.items().members).toEqual({ "/src": "box1" });
  });

  it("renaming a member re-keys it, and undoing the rename keys it back", () => {
    const view = editor();
    // As the Parameter panel does: straight through the history, no boxes part.
    expect(view.history.dispatch([{ type: "node/rename", path: "/f", name: "blur" }]).ok).toBe(true);
    expect(view.items().members).toEqual({ "/src": "box1", "/blur": "box1" });
    view.history.undo();
    expect(view.items().members).toEqual({ "/src": "box1", "/f": "box1" });
  });
});

import { createStore, validate, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { cancelDrag } from "./cancel-drag.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import type { Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import type { PointerModifiers } from "./intents.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene } from "./scene.js";
import { selectNodes } from "./selection.js";
import { graphWhileDragging } from "./shake-loose.js";
import { DEFAULT_SHAKE } from "./shake.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";
import { initialView } from "./view.js";

/*
 *   /a (0,0)       /p (400,0)
 *     |              |            /n (800,0), unwired
 *   /b (0,200)     /q (400,200)
 *     |
 *   /c (0,400)
 *
 * The p → q wire runs down x = 475.
 */
const graph = graphOf(
  {
    "/a": node("source"),
    "/b": node("filter"),
    "/c": node("filter", { display: true }),
    "/p": node("source"),
    "/q": node("filter"),
    "/n": node("filter"),
  },
  [wire("/a", "/b"), wire("/b", "/c"), wire("/p", "/q")],
);
const layout: Layout = {
  "/a": { x: 0, y: 0 },
  "/b": { x: 0, y: 200 },
  "/c": { x: 0, y: 400 },
  "/p": { x: 400, y: 0 },
  "/q": { x: 400, y: 200 },
  "/n": { x: 800, y: 0 },
};

function body(path: string): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no layout for ${path}`);
  return { x: position.x + 60, y: position.y + 15 };
}

/** On the p → q wire. */
const onPQ: Point = { x: 476, y: 115 };

/** A graph's wires in a fixed order: which wires there are, not the order they were made in. */
function wiresOf(from: Graph): string[] {
  return from.wires.map((each) => `${each.from.node}.${each.from.output} → ${each.to.node}.${each.to.input}`).sort();
}

function connect(from: string, to: string, input = 0): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input } };
}

function disconnect(to: string, input = 0): Command {
  return { type: "wire/disconnect", to: { node: to, input } };
}

const NONE: PointerModifiers = { shift: false, alt: false, cmd: false };

/**
 * The pure gesture steps the network view's drags are made of, beside the
 * same pointer input sent to an editor store over the store: the scene shows
 * the graph as the drag sees it (shaken wires gone); the editor store's
 * release dispatches a node drag's commands with the move as one entry, or
 * records the move alone; Esc cancels and the release that follows is not the
 * gesture's. `positions` are the editor store's.
 */
function editor(start: GestureState = IDLE) {
  const store = createStore({ graph, types: insertTypes });
  const data = { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } };
  const editorStore = createEditorStore({ store, types: insertTypes, data });
  if (start.selection.nodes.length > 0) editorStore.dispatch({ type: "selection/set", nodes: start.selection.nodes });
  const mode = start.hold === "knife" ? "knife" : start.hold === "wireStroke" ? "wire-stroke" : undefined;
  let positions: Layout = layout;
  let state = start;
  let time = 0;

  function context(): GestureContext {
    const shown: Graph = graphWhileDragging(state, store.getGraph());
    const drawn = scene({
      graph: shown,
      types: insertTypes,
      layout: positions,
      view: initialView(),
      selection: state.selection,
      problems: validate(shown, insertTypes),
      insertTarget: state.drag?.kind === "nodes" ? state.drag.insert : null,
    });
    return { graph: store.getGraph(), scene: drawn, layout: positions, types: insertTypes, shake: DEFAULT_SHAKE };
  }

  function apply(result: GestureResult): void {
    state = result.state;
    positions = result.layout;
  }

  return {
    store,
    editorStore,
    get state() {
      return state;
    },
    get positions() {
      return editorStore.getState().layout;
    },
    shownWires: () => context().scene.wires.length,
    press(point: Point): void {
      apply(pointerDown(state, context(), point, NO_MODIFIERS));
      editorStore.dispatch(mode === undefined ? { type: "pointer/down", point, modifiers: NONE } : { type: "pointer/down", point, modifiers: NONE, mode });
    },
    move(point: Point, after = 10): void {
      time += after;
      apply(pointerMove(state, context(), point, NO_MODIFIERS, time));
      editorStore.dispatch({ type: "pointer/move", point, modifiers: NONE, time });
    },
    /** Four quick 40 px strokes left and right around `point`, every 10 ms. */
    shake(point: Point): void {
      for (const dx of [10, 20, 30, 40, 30, 20, 10, 0, -10, 0, 10, 20, 30, 40, 30, 20, 10, 0]) this.move({ x: point.x + dx, y: point.y });
    },
    release(point: Point): void {
      apply(pointerUp(state, context(), point, NO_MODIFIERS));
      expect(editorStore.dispatch({ type: "pointer/up", point, modifiers: NONE }).ok).toBe(true);
    },
    escape(): void {
      apply(cancelDrag(state, context()));
      editorStore.dispatch({ type: "gesture/cancel" });
    },
  };
}

describe("shake a node out of a chain", () => {
  it("previews the node coming loose and the chain healed while dragging", () => {
    const view = editor();
    view.press(body("/b"));
    view.shake(body("/b"));
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.loose?.commands : null).toEqual([connect("/a", "/c"), disconnect("/b")]);
    expect(wiresOf(graphWhileDragging(view.state, view.store.getGraph()))).toEqual(["/a.0 → /c.0", "/p.0 → /q.0"]);
    // Nothing is dispatched yet.
    expect(view.store.getGraph()).toBe(graph);
    expect(view.shownWires()).toBe(2);
  });

  it("does nothing without a shake", () => {
    const view = editor();
    view.press(body("/b"));
    view.move({ x: 200, y: 215 });
    view.move({ x: 300, y: 215 });
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.loose : "no drag").toBeNull();
    view.release({ x: 300, y: 215 });
    expect(view.store.getGraph()).toBe(graph);
  });

  it("is one undo step with the move on release", () => {
    const view = editor();
    view.press(body("/b"));
    view.shake(body("/b"));
    view.move({ x: 260, y: 400 });
    view.release({ x: 260, y: 400 });
    expect(wiresOf(view.store.getGraph())).toEqual(["/a.0 → /c.0", "/p.0 → /q.0"]);
    expect(view.positions["/b"]).toEqual({ x: 200, y: 385 });

    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(graph);
    expect(view.positions["/b"]).toEqual(layout["/b"]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("lets the loosened node drop onto a wire, in the same undo step", () => {
    const view = editor();
    view.press(body("/b"));
    view.shake(body("/b"));
    view.move(onPQ);
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.insert : null).toEqual({ wire: { node: "/q", input: 0 }, accepted: true });
    view.release(onPQ);
    expect(wiresOf(view.store.getGraph())).toEqual(["/a.0 → /c.0", "/b.0 → /q.0", "/p.0 → /b.0"]);

    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(graph);
    expect(view.positions["/b"]).toEqual(layout["/b"]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("shakes a dragged set out, keeping the wire between its nodes", () => {
    const view = editor({ selection: selectNodes(["/b", "/c"], "/b"), drag: null });
    view.press(body("/b"));
    view.shake(body("/b"));
    view.move({ x: 260, y: 400 });
    // A set is never dropped onto a wire.
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.insertable : null).toBe(false);
    view.release({ x: 260, y: 400 });
    expect(wiresOf(view.store.getGraph())).toEqual(["/b.0 → /c.0", "/p.0 → /q.0"]);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(graph);
  });

  it("leaves the graph untouched when Esc cancels after a shake", () => {
    const view = editor();
    view.press(body("/b"));
    view.shake(body("/b"));
    view.move(onPQ);
    view.escape();
    expect(view.state.drag).toBeNull();
    expect(view.positions["/b"]).toEqual(layout["/b"]);
    expect(view.shownWires()).toBe(3);
    // Esc let go of the pointer: the release that follows is not the gesture's.
    view.release(onPQ);
    expect(view.store.getGraph()).toBe(graph);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("ignores a shake of a node without wires", () => {
    const view = editor();
    view.press(body("/n"));
    view.shake(body("/n"));
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.loose : "no drag").toBeNull();
    view.release(body("/n"));
    expect(view.store.getGraph()).toBe(graph);
  });

  it("does not shake while the knife key is held: the press starts the knife", () => {
    const view = editor({ selection: IDLE.selection, drag: null, hold: "knife" });
    view.press(body("/b"));
    view.shake(body("/b"));
    expect(view.state.drag?.kind).toBe("knife");
    expect(graphWhileDragging(view.state, view.store.getGraph())).toBe(graph);
  });

  it("does not drag or shake while the wire-stroke key is held: the press starts the wire stroke", () => {
    const view = editor({ selection: IDLE.selection, drag: null, hold: "wireStroke" });
    view.press(body("/b"));
    view.shake(body("/b"));
    expect(view.state.drag?.kind).toBe("wireStroke");
    expect(view.state.selection.nodes).toEqual([]);
    expect(graphWhileDragging(view.state, view.store.getGraph())).toBe(graph);
    view.release(body("/b"));
    expect(view.store.getGraph()).toBe(graph);
  });

  it("takes the thresholds from the context: a slow wobble is not a shake", () => {
    const view = editor();
    view.press(body("/b"));
    for (const dx of [20, 40, 20, 0, -20, 0, 20, 40, 20, 0]) view.move({ x: body("/b").x + dx, y: body("/b").y }, 150);
    const drag = view.state.drag;
    expect(drag?.kind === "nodes" ? drag.loose : "no drag").toBeNull();
  });
});

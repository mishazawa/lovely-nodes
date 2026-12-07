import { createStore, validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { cancelDrag } from "./cancel-drag.js";
import { createEditorStore } from "./editor-store.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import { matchKey, resolveKeymap } from "./keymap.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene } from "./scene.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/*
 *   /src (0,0)        /s2 (200,0)
 *      |
 *   /f (0,100)
 */
const graph = graphOf({ "/src": node("source"), "/s2": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);
const layout: Layout = { "/src": { x: 0, y: 0 }, "/s2": { x: 200, y: 0 }, "/f": { x: 0, y: 100 } };
const keymap = resolveKeymap({}, "mac");
const ESC = { key: "Escape", meta: false, ctrl: false, shift: false };

const body = (path: string): Point => ({ x: layout[path]!.x + 60, y: layout[path]!.y + 15 });
const output = (path: string): Point => ({ x: layout[path]!.x + NODE_WIDTH / 2, y: layout[path]!.y + NODE_HEIGHT });

/**
 * The network view's loop over a store and an editor store: a pointer up
 * records a node move as one entry (`layout/move`); Esc (through the keymap) cancels the drag
 * and the pointer up that follows is no longer the gesture's.
 */
function editor(start: GestureState = IDLE) {
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types });
  let positions: Layout = layout;
  let state = start;
  let pointerHeld = false;

  function context(): GestureContext {
    const now: Graph = store.getGraph();
    const drawn = scene({
      graph: now,
      types,
      layout: positions,
      view: initialView(),
      selection: state.selection,
      problems: validate(now, types),
      wireDraft: state.drag?.kind === "wire" ? state.drag.draft : null,
    });
    return { graph: now, scene: drawn, layout: positions };
  }

  function apply(result: GestureResult): void {
    state = result.state;
    positions = result.layout;
    if (result.transaction !== null) expect(editorStore.dispatch({ type: "graph/edit", commands: result.transaction }).ok).toBe(true);
  }

  return {
    down(point: Point): void {
      pointerHeld = true;
      apply(pointerDown(state, context(), point, NO_MODIFIERS));
    },
    move(point: Point): void {
      if (pointerHeld && state.drag !== null) apply(pointerMove(state, context(), point));
    },
    up(point: Point): void {
      if (!pointerHeld) return;
      pointerHeld = false;
      const drag = state.drag;
      apply(pointerUp(state, context(), point));
      if (drag?.kind === "nodes") {
        const moved = Object.fromEntries(drag.paths.flatMap((path) => (positions[path] === undefined ? [] : [[path, positions[path]]])));
        editorStore.dispatch({ type: "layout/move", positions: moved });
      }
    },
    escape(): void {
      if (matchKey(ESC, keymap) !== "cancel") throw new Error("Esc should be cancel");
      pointerHeld = false;
      apply(cancelDrag(state, context()));
    },
    get state() {
      return state;
    },
    get positions() {
      return positions;
    },
    editorStore,
    store,
  };
}

describe("cancelDrag (Esc)", () => {
  it("puts a dragged node back where it was and adds no history entry", () => {
    const view = editor();
    view.down(body("/s2"));
    view.move({ x: 400, y: 300 });
    expect(view.positions["/s2"]).not.toEqual(layout["/s2"]);
    view.escape();
    view.up({ x: 400, y: 300 });
    expect(view.positions["/s2"]).toEqual(layout["/s2"]);
    expect(view.state.drag).toBeNull();
    expect(view.state.selection).toEqual(selectNode("/s2"));
    expect(view.editorStore.canUndo()).toBe(false);
    expect(view.store.getGraph()).toBe(graph);
  });

  it("puts a dragged set back", () => {
    const view = editor({ selection: selectNodes(["/src", "/f"]), drag: null });
    view.down(body("/f"));
    view.move({ x: 300, y: 400 });
    view.escape();
    expect(view.positions["/src"]).toEqual(layout["/src"]);
    expect(view.positions["/f"]).toEqual(layout["/f"]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("drops a wire being dragged without wiring", () => {
    const view = editor();
    view.down(output("/s2"));
    expect(view.state.drag?.kind).toBe("wire");
    view.move(body("/f"));
    view.escape();
    view.up(body("/f"));
    expect(view.state.drag).toBeNull();
    expect(view.store.getGraph()).toBe(graph);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("gives back the selection from before a selection box", () => {
    const view = editor({ selection: selectNode("/s2"), drag: null });
    view.down({ x: -20, y: -20 });
    view.move({ x: 150, y: 200 });
    view.escape();
    expect(view.state).toEqual({ selection: selectNode("/s2"), drag: null });
  });

  it("keeps the hold key and leaves an idle state as it is", () => {
    const start: GestureState = { selection: selectNode("/s2"), drag: null, hold: "knife" };
    const view = editor(start);
    view.escape();
    expect(view.state).toBe(start);
  });
});

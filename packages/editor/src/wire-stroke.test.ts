import { createStore, validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { cancelDrag } from "./cancel-drag.js";
import { createEditorStore } from "./editor-store.js";
import type { Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene, type Scene } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/*
 *   /s1 (0,0)      /s2 (200,0)
 *   /f1 (0,100)
 *   /f2 (0,200)    /m (200,200), a merge
 *
 * Boxes are 150 × 30, so /s1 spans x 0–150, y 0–30, and so on. No wires.
 */
const graph = graphOf({
  "/s1": node("source"),
  "/s2": node("source"),
  "/f1": node("filter"),
  "/f2": node("filter", { display: true }),
  "/m": node("merge"),
});
const layout: Layout = {
  "/s1": { x: 0, y: 0 },
  "/s2": { x: 200, y: 0 },
  "/f1": { x: 0, y: 100 },
  "/f2": { x: 0, y: 200 },
  "/m": { x: 200, y: 200 },
};
const HELD: GestureState = { ...IDLE, hold: "wireStroke" };

/** The network view's loop over a store and an editor store, with the wire-stroke key held unless said otherwise. */
function editor(start: GestureState = HELD) {
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types });
  let state = start;
  let dispatched = 0;

  function drawn(): Scene {
    const now: Graph = store.getGraph();
    const drag = state.drag;
    return scene({
      graph: now,
      types,
      layout,
      view: initialView(),
      selection: state.selection,
      problems: validate(now, types),
      wireStroke: drag?.kind === "wireStroke" ? { stroke: drag.stroke, visited: drag.visited, wires: drag.wires } : null,
    });
  }

  function context(): GestureContext {
    return { graph: store.getGraph(), types, scene: drawn(), layout };
  }

  function apply(result: GestureResult): void {
    state = result.state;
    if (result.transaction !== null) {
      dispatched++;
      expect(editorStore.dispatch({ type: "graph/edit", commands: result.transaction }).ok).toBe(true);
    }
  }

  return {
    stroke(points: readonly Point[]): void {
      const [first, ...rest] = points;
      if (first === undefined) return;
      apply(pointerDown(state, context(), first, NO_MODIFIERS));
      for (const point of rest) apply(pointerMove(state, context(), point));
    },
    up(point: Point): void {
      apply(pointerUp(state, context(), point));
    },
    escape(): void {
      apply(cancelDrag(state, context()));
    },
    releaseKey(): void {
      state = { ...state, hold: null };
    },
    undo: () => editorStore.undo(),
    state: () => state,
    scene: drawn,
    wires: () => store.getGraph().wires,
    dispatched: () => dispatched,
  };
}

const visited = (view: ReturnType<typeof editor>): readonly string[] => {
  const drag = view.state().drag;
  return drag?.kind === "wireStroke" ? drag.visited : [];
};

describe("wire stroke: wire many nodes in one stroke", () => {
  it("wires a chain in one transaction; one undo removes every wire", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 15 }, { x: 75, y: 115 }, { x: 75, y: 215 }]);
    expect(view.wires()).toEqual([]);
    view.up({ x: 75, y: 215 });
    expect(view.dispatched()).toBe(1);
    expect(view.wires()).toEqual([wire("/s1", "/f1"), wire("/f1", "/f2")]);
    view.undo();
    expect(view.wires()).toEqual([]);
  });

  it("highlights the visited nodes, draws the planned wires and the stroke", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 15 }, { x: 75, y: 115 }]);
    const drawn = view.scene().wireStroke;
    expect(drawn?.stroke).toEqual([{ x: 75, y: 15 }, { x: 75, y: 115 }]);
    expect(drawn?.visited).toEqual(["/s1", "/f1"]);
    expect(drawn?.wires).toHaveLength(1);
    expect(drawn?.wires[0]?.start).toEqual({ x: 75, y: 30 });
    expect(drawn?.wires[0]?.end).toEqual({ x: 75, y: 100 });
  });

  it("visits the nodes one long segment crosses in the order it reaches them", () => {
    const view = editor();
    view.stroke([{ x: 75, y: -20 }, { x: 75, y: 250 }]);
    expect(visited(view)).toEqual(["/s1", "/f1", "/f2"]);
  });

  it("ignores a revisit", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 15 }, { x: 75, y: 115 }, { x: 75, y: 15 }, { x: 175, y: 15 }, { x: 175, y: 215 }, { x: 75, y: 215 }]);
    expect(visited(view)).toEqual(["/s1", "/f1", "/f2"]);
    view.up({ x: 75, y: 215 });
    expect(view.wires()).toEqual([wire("/s1", "/f1"), wire("/f1", "/f2")]);
  });

  it("puts sources onto a merge in visit order", () => {
    const view = editor();
    view.stroke([{ x: 275, y: 15 }, { x: 75, y: 15 }, { x: 75, y: 60 }, { x: 275, y: 60 }, { x: 275, y: 215 }]);
    // Both planned wires are drawn; the second ends at the merge bar's free slot.
    expect(view.scene().wireStroke?.wires).toHaveLength(2);
    view.up({ x: 275, y: 215 });
    expect(view.wires()).toEqual([wire("/s2", "/m", 0), wire("/s1", "/m", 1)]);
  });

  it("Esc makes nothing", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 15 }, { x: 75, y: 215 }]);
    view.escape();
    expect(view.state().drag).toBeNull();
    view.up({ x: 75, y: 215 });
    expect(view.dispatched()).toBe(0);
    expect(view.wires()).toEqual([]);
  });

  it("letting go of the key before the button makes nothing", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 15 }, { x: 75, y: 215 }]);
    view.releaseKey();
    view.up({ x: 75, y: 215 });
    expect(view.dispatched()).toBe(0);
    expect(view.wires()).toEqual([]);
  });

  it("one node visited, or a click without movement, makes nothing", () => {
    const one = editor();
    one.stroke([{ x: 75, y: 15 }, { x: 120, y: 60 }]);
    one.up({ x: 120, y: 60 });
    expect(one.dispatched()).toBe(0);

    const click = editor();
    click.stroke([{ x: 75, y: 15 }]);
    click.up({ x: 75, y: 15 });
    expect(click.dispatched()).toBe(0);
  });

  it("wins over box select and node drag: the press starts the stroke wherever it lands", () => {
    const empty = editor();
    empty.stroke([{ x: -50, y: -50 }]);
    expect(empty.state().drag?.kind).toBe("wireStroke");
    expect(empty.scene().box).toBeNull();

    const onNode = editor();
    onNode.stroke([{ x: 75, y: 15 }, { x: 75, y: 60 }]);
    expect(onNode.state().drag?.kind).toBe("wireStroke");
    expect(onNode.state().selection.nodes).toEqual([]);

    const plain = editor(IDLE);
    plain.stroke([{ x: -50, y: -50 }]);
    expect(plain.state().drag?.kind).toBe("box");
  });
});

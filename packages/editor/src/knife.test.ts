import { createStore, validate, type Graph, type InputRef } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes, toggleCollapsed } from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES, type BoxesAndNotes } from "./boxes-notes.js";
import { cancelDrag } from "./cancel-drag.js";
import { createEditorStore } from "./editor-store.js";
import type { Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import { cutCommands } from "./knife.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene, type Scene } from "./scene.js";
import { selectWire } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/*
 *   /a (0,0)    /b (200,0)     /s1 (400,0)  /s2 (600,0)  /s3 (800,0)
 *     |           |                  \          |          /
 *   /fa (0,100) /fb (200,100)             /m (600,150), a merge
 *                               /lone (400,300), unwired: it could be dropped onto a wire
 *
 * The a and b wires run from y 30 to y 100 (their middles at y 65); the merge
 * wires from y 30 to y 150 (their middles at y 90, between x 557 and x 781).
 */
const graph = graphOf(
  {
    "/a": node("source"),
    "/b": node("source"),
    "/fa": node("filter"),
    "/fb": node("filter", { display: true }),
    "/s1": node("source"),
    "/s2": node("source"),
    "/s3": node("source"),
    "/m": node("merge"),
    "/lone": node("filter"),
  },
  [wire("/a", "/fa"), wire("/b", "/fb"), wire("/s1", "/m", 0), wire("/s2", "/m", 1), wire("/s3", "/m", 2)],
);
const layout: Layout = {
  "/a": { x: 0, y: 0 },
  "/b": { x: 200, y: 0 },
  "/fa": { x: 0, y: 100 },
  "/fb": { x: 200, y: 100 },
  "/s1": { x: 400, y: 0 },
  "/s2": { x: 600, y: 0 },
  "/s3": { x: 800, y: 0 },
  "/m": { x: 600, y: 150 },
  "/lone": { x: 400, y: 300 },
};
const KNIFE: GestureState = { ...IDLE, hold: "knife" };

/** The network view's loop over a store and an editor store, with the knife key held unless said otherwise. */
function editor(start: GestureState = KNIFE, boxes: BoxesAndNotes = EMPTY_BOXES_AND_NOTES) {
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
      boxes,
      knife: drag?.kind === "knife" ? { stroke: drag.stroke, cut: drag.cut } : null,
    });
  }

  function context(): GestureContext {
    return { graph: store.getGraph(), types, scene: drawn(), layout, boxes };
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

const into = (node: string, input = 0): InputRef => ({ node, input });

describe("knife: cut wires with a stroke", () => {
  it("cuts the two wires a stroke crosses in one transaction, one undo", () => {
    const view = editor();
    view.stroke([{ x: -20, y: 65 }, { x: 150, y: 70 }, { x: 380, y: 60 }]);
    expect(view.wires()).toHaveLength(5);
    view.up({ x: 380, y: 60 });
    expect(view.dispatched()).toBe(1);
    expect(view.wires().map((w) => w.to.node)).toEqual(["/m", "/m", "/m"]);
    view.undo();
    expect(view.wires()).toEqual(graph.wires);
  });

  it("marks the wires crossed so far in the scene and draws the stroke", () => {
    const view = editor();
    view.stroke([{ x: -20, y: 65 }, { x: 100, y: 65 }]);
    const drawn = view.scene();
    expect(drawn.knife).toEqual([{ x: -20, y: 65 }, { x: 100, y: 65 }]);
    expect(drawn.wires.filter((w) => w.cut).map((w) => w.to)).toEqual([into("/fa")]);
  });

  it("cuts three wires into one multi-input highest first; undo restores their order", () => {
    expect(cutCommands([into("/m", 0), into("/fa"), into("/m", 2), into("/m", 1)])).toEqual([
      { type: "wire/disconnect", to: into("/fa") },
      { type: "wire/disconnect", to: into("/m", 2) },
      { type: "wire/disconnect", to: into("/m", 1) },
      { type: "wire/disconnect", to: into("/m", 0) },
    ]);
    const view = editor();
    view.stroke([{ x: 500, y: 90 }, { x: 850, y: 90 }]);
    view.up({ x: 850, y: 90 });
    expect(view.wires().some((w) => w.to.node === "/m")).toBe(false);
    view.undo();
    const merge = view.wires().filter((w) => w.to.node === "/m");
    expect(merge.map((w) => [w.from.node, w.to.input]).sort()).toEqual([
      ["/s1", 0],
      ["/s2", 1],
      ["/s3", 2],
    ]);
  });

  it("Esc cuts nothing", () => {
    const view = editor();
    view.stroke([{ x: -20, y: 65 }, { x: 380, y: 65 }]);
    view.escape();
    expect(view.state().drag).toBeNull();
    view.up({ x: 380, y: 65 });
    expect(view.dispatched()).toBe(0);
    expect(view.wires()).toEqual(graph.wires);
  });

  it("letting go of the knife key before the button cuts nothing", () => {
    const view = editor();
    view.stroke([{ x: -20, y: 65 }, { x: 380, y: 65 }]);
    view.releaseKey();
    view.up({ x: 380, y: 65 });
    expect(view.dispatched()).toBe(0);
    expect(view.wires()).toEqual(graph.wires);
  });

  it("a click without movement cuts nothing, even on a wire", () => {
    const view = editor();
    view.stroke([{ x: 75, y: 65 }]);
    view.up({ x: 75, y: 65 });
    expect(view.dispatched()).toBe(0);
  });

  it("wins over box select, node drag and wire drag: the press starts the knife wherever it lands", () => {
    const empty = editor();
    empty.stroke([{ x: -50, y: -50 }]);
    expect(empty.state().drag?.kind).toBe("knife");
    expect(empty.scene().box).toBeNull();

    const onNode = editor();
    onNode.stroke([{ x: 60, y: 15 }, { x: 60, y: 300 }]);
    expect(onNode.state().drag?.kind).toBe("knife");
    expect(onNode.state().selection.nodes).toEqual([]);

    const onOutput = editor();
    onOutput.stroke([{ x: 75, y: 30 }]);
    expect(onOutput.state().drag?.kind).toBe("knife");

    // Without the key the same press on empty space is a box select.
    const plain = editor(IDLE);
    plain.stroke([{ x: -50, y: -50 }]);
    expect(plain.state().drag?.kind).toBe("box");
  });

  it("wins over dragging a node that could drop onto a wire: no insert target, the node stays put", () => {
    const view = editor();
    view.stroke([{ x: 460, y: 315 }, { x: 75, y: 65 }]);
    expect(view.state().drag?.kind).toBe("knife");
    expect(view.scene().wires.every((w) => w.insert === null)).toBe(true);
    view.up({ x: 75, y: 65 });
    expect(view.dispatched()).toBe(1);
    expect(view.wires().map((w) => w.to.node)).toEqual(["/fb", "/m", "/m", "/m"]);
    expect(view.scene().nodes.find((n) => n.path === "/lone")?.box).toMatchObject({ x: 400, y: 300 });
  });

  it("deselects a cut selected wire and keeps a selection it did not cut", () => {
    const cutSelected = editor({ ...KNIFE, selection: selectWire(into("/fa")) });
    cutSelected.stroke([{ x: -20, y: 65 }, { x: 150, y: 65 }]);
    cutSelected.up({ x: 150, y: 65 });
    expect(cutSelected.state().selection.wire).toBeNull();

    const other = editor({ ...KNIFE, selection: selectWire(into("/fb")) });
    other.stroke([{ x: -20, y: 65 }, { x: 150, y: 65 }]);
    other.up({ x: 150, y: 65 });
    expect(other.state().selection.wire).toEqual(into("/fb"));
  });

  it("cuts a wire drawn to a collapsed network box's bar", () => {
    const boxed = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/fa"], layout, { x: 0, y: 0 }).data;
    const collapsed = toggleCollapsed(boxed, "/", { type: "box", id: "box1" });
    const view = editor(KNIFE, collapsed);
    const toBar = view.scene().wires.find((w) => w.to.node === "/fa");
    if (toBar === undefined) throw new Error("the wire to the box should be drawn");
    const middle = { x: (toBar.start.x + toBar.end.x) / 2, y: (toBar.start.y + toBar.end.y) / 2 };
    view.stroke([{ x: middle.x - 30, y: middle.y }, { x: middle.x + 30, y: middle.y }]);
    view.up({ x: middle.x + 30, y: middle.y });
    expect(view.wires().some((w) => w.to.node === "/fa")).toBe(false);
  });
});

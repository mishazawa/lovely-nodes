import { createStore, validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { duplicateDrag } from "./duplicate-drag.js";
import { createEditorHistory } from "./editor-history.js";
import { IDLE, type GestureContext, type GestureState } from "./gesture.js";
import { layoutChange, restorePositions } from "./history.js";
import type { Layout } from "./layout.js";
import { pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene } from "./scene.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/*
 *   /src (0,0) → /f (0,100, display)      /s2 (300,0)
 */
const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }), "/s2": node("source") }, [wire("/src", "/f")]);
const layout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/s2": { x: 300, y: 0 } };

function context(current: Graph, positions: Layout): GestureContext {
  const view = initialView();
  const built = scene({ graph: current, types, layout: positions, view, selection: IDLE.selection, problems: validate(current, types) });
  return { graph: current, scene: built, layout: positions };
}

describe("duplicateDrag", () => {
  it("copies the selection onto itself, selected and grabbed", () => {
    const state: GestureState = { selection: selectNodes(["/src", "/f"]), drag: null };
    const result = duplicateDrag(state, context(graph, layout), types, "/", { x: 60, y: 115 });
    expect(result?.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "f1", parms: {} },
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src1", parms: {} },
      { type: "wire/connect", from: { node: "/src1", output: 0 }, to: { node: "/f1", input: 0 } },
    ]);
    expect(result?.state.selection).toEqual(selectNodes(["/f1", "/src1"]));
    expect(result?.layout["/src1"]).toEqual(layout["/src"]);
    expect(result?.layout["/f1"]).toEqual(layout["/f"]);
    expect(result?.state.drag).toMatchObject({ kind: "nodes", paths: ["/f1", "/src1"], moved: false });
  });

  it("copies only the pressed node when it is not selected", () => {
    const state: GestureState = { selection: selectNode("/src"), drag: null };
    const result = duplicateDrag(state, context(graph, layout), types, "/", { x: 360, y: 15 });
    expect(result?.state.selection).toEqual(selectNode("/s1"));
  });

  it("is null off a node, so the press is an ordinary one", () => {
    expect(duplicateDrag(IDLE, context(graph, layout), types, "/", { x: 800, y: 800 })).toBeNull();
  });

  it("creating and dragging the copy is one history entry", () => {
    const store = createStore({ graph, types });
    const history = createEditorHistory(store);
    let positions = layout;
    const start = duplicateDrag({ selection: selectNode("/f"), drag: null }, context(graph, positions), types, "/", { x: 60, y: 115 });
    if (start === null || start.transaction === null) throw new Error("no duplicate");

    // What the network view does: open an entry, dispatch, drag, record the move, close.
    history.open("duplicate");
    expect(history.dispatch(start.transaction).ok).toBe(true);
    positions = start.layout;
    const moved = pointerMove(start.state, context(store.getGraph(), positions), { x: 160, y: 215 });
    positions = moved.layout;
    const released = pointerUp(moved.state, context(store.getGraph(), positions), { x: 160, y: 215 });
    if (start.state.drag?.kind !== "nodes") throw new Error("expected a node drag");
    const change = layoutChange(start.state.drag.start, released.layout, start.state.drag.paths);
    if (change === null) throw new Error("expected a move");
    history.record(change);
    history.close();

    expect(store.getGraph().nodes["/f1"]).toEqual(node("filter"));
    expect(released.layout["/f1"]).toEqual({ x: 100, y: 200 });
    expect(history.getHistory().undo).toHaveLength(1);

    history.undo();
    expect(store.getGraph()).toEqual(graph);
    expect(history.canUndo()).toBe(false);

    let redoPositions: Layout = {};
    history.subscribe((step) => {
      redoPositions = step.positions;
    });
    history.redo();
    expect(store.getGraph().nodes["/f1"]).toEqual(node("filter"));
    expect(restorePositions(layout, redoPositions)["/f1"]).toEqual({ x: 100, y: 200 });
  });
});

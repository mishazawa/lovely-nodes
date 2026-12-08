import { createStore, validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { duplicateDrag } from "./duplicate-drag.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import { IDLE, type GestureContext, type GestureState } from "./gesture.js";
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

  it("keeps the wires into the copy from nodes not copied", () => {
    const state: GestureState = { selection: selectNode("/f"), drag: null };
    const result = duplicateDrag(state, context(graph, layout), types, "/", { x: 60, y: 115 });
    expect(result?.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "f1", parms: {} },
      { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/f1", input: 0 } },
    ]);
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
    // The pure steps: the copy is made at the press and dragged with the pointer.
    const start = duplicateDrag({ selection: selectNode("/f"), drag: null }, context(graph, layout), types, "/", { x: 60, y: 115 });
    if (start === null || start.transaction === null) throw new Error("no duplicate");
    const copied = createStore({ graph, types });
    copied.dispatch(start.transaction);
    const moved = pointerMove(start.state, context(copied.getGraph(), start.layout), { x: 160, y: 215 });
    const released = pointerUp(moved.state, context(copied.getGraph(), moved.layout), { x: 160, y: 215 });
    expect(released.layout["/f1"]).toEqual({ x: 100, y: 200 });

    // The same Alt+drag through the editor store, as the network view sends it.
    const store = createStore({ graph, types });
    const data = { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } };
    const editorStore = createEditorStore({ store, types, data });
    const none = { shift: false, alt: false, cmd: false };
    editorStore.dispatch({ type: "selection/set", nodes: ["/f"] });
    editorStore.dispatch({ type: "pointer/down", point: { x: 60, y: 115 }, modifiers: { ...none, alt: true } });
    editorStore.dispatch({ type: "pointer/move", point: { x: 160, y: 215 }, modifiers: none });
    editorStore.dispatch({ type: "pointer/up", point: { x: 160, y: 215 }, modifiers: none });

    expect(store.getGraph().nodes["/f1"]).toEqual(node("filter"));
    expect(editorStore.getState().layout["/f1"]).toEqual({ x: 100, y: 200 });

    // One entry: one undo takes back the copy and its move.
    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph);
    expect(editorStore.canUndo()).toBe(false);

    expect(editorStore.redo()).toBe(true);
    expect(store.getGraph().nodes["/f1"]).toEqual(node("filter"));
    expect(editorStore.getState().layout["/f1"]).toEqual({ x: 100, y: 200 });
  });
});

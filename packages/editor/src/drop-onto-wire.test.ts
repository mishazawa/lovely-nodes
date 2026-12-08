import { createStore, validate, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { cancelDrag } from "./cancel-drag.js";
import { dotOnWire } from "./dot-on-wire.js";
import { duplicateDrag } from "./duplicate-drag.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureContext, type GestureState, type Modifiers } from "./gesture.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { tabCreate } from "./tab-create.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";
import { initialView } from "./view.js";

/*
 *   /a (0,0)    /c (10,0)       /n filter (300,300), unwired
 *     |           |             /s source (300,400) → /w filter (500,400)
 *                               /o filter (500,600) → /k sink (300,500)
 *   /b (0,200)  /d (10,200)
 *
 * Two vertical wires: a → b at x = 75, c → d at x = 85.
 */
const graph = graphOf(
  {
    "/a": node("source"),
    "/b": node("filter", { display: true }),
    "/c": node("source"),
    "/d": node("filter"),
    "/n": node("filter"),
    "/s": node("source"),
    "/k": { type: "test::sink::v1", parms: {}, flags: {} },
    "/w": node("filter"),
    "/o": node("filter"),
  },
  [wire("/a", "/b"), wire("/c", "/d"), wire("/o", "/k"), wire("/s", "/w")],
);
const layout: Layout = {
  "/a": { x: 0, y: 0 },
  "/b": { x: 0, y: 200 },
  "/c": { x: 10, y: 0 },
  "/d": { x: 10, y: 200 },
  "/n": { x: 300, y: 300 },
  "/s": { x: 300, y: 400 },
  "/k": { x: 300, y: 500 },
  "/w": { x: 500, y: 400 },
  "/o": { x: 500, y: 600 },
};
const SHIFT: Modifiers = { shift: true, command: false };

function body(path: string): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no layout for ${path}`);
  return { x: position.x + 60, y: position.y + 15 };
}

function context(current: Layout, state: GestureState, from: Graph = graph): GestureContext {
  const drawn = scene({
    graph: from,
    types: insertTypes,
    layout: current,
    view: initialView(),
    selection: state.selection,
    problems: validate(from, insertTypes),
    insertTarget: state.drag?.kind === "nodes" ? state.drag.insert : null,
  });
  return { graph: from, scene: drawn, layout: current, types: insertTypes };
}

/** Presses on `path`, drags to `to` and releases there, as the network view does. */
function dragTo(path: string, to: Point, options: { start?: GestureState; modifiers?: Modifiers; release?: Modifiers } = {}) {
  let state = options.start ?? IDLE;
  let current = layout;
  const pressed = pointerDown(state, context(current, state), body(path), options.modifiers ?? NO_MODIFIERS);
  state = pressed.state;
  const moved = pointerMove(state, context(current, state), to, options.modifiers ?? NO_MODIFIERS);
  state = moved.state;
  current = moved.layout;
  const hover = state.drag?.kind === "nodes" ? state.drag.insert : null;
  const released = pointerUp(state, context(current, state), to, options.release ?? options.modifiers ?? NO_MODIFIERS);
  return { hover, transaction: released.transaction, layout: released.layout, state: released.state };
}

/** On the a → b wire, at x = 75, nearer to it than to c → d at x = 85. */
const onAB: Point = { x: 76, y: 115 };

describe("drop a node onto a wire", () => {
  it("highlights the wire under the pointer and inserts the node into it on release", () => {
    const result = dragTo("/n", onAB);
    expect(result.hover).toEqual({ wire: { node: "/b", input: 0 }, accepted: true });
    expect(result.transaction).toEqual([
      { type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/n", input: 0 } },
      { type: "wire/connect", from: { node: "/n", output: 0 }, to: { node: "/b", input: 0 } },
    ]);
    expect(result.state).toEqual({ selection: selectNode("/n"), drag: null });
  });

  it("takes the nearest of two wires under the pointer", () => {
    expect(dragTo("/n", { x: 83, y: 115 }).hover?.wire).toEqual({ node: "/d", input: 0 });
    expect(dragTo("/n", { x: 79, y: 115 }).hover?.wire).toEqual({ node: "/b", input: 0 });
  });

  it("marks a wire no input of the node accepts", () => {
    const audio = graphOf({ ...graph.nodes, "/au": node("audio"), "/m": node("mix") }, [...graph.wires, wire("/au", "/m", 1)]);
    const audioLayout = { ...layout, "/au": { x: 600, y: 0 }, "/m": { x: 600, y: 200 } };
    let state: GestureState = IDLE;
    state = pointerDown(state, context(audioLayout, state, audio), body("/n"), NO_MODIFIERS).state;
    // The audio wire runs from (675, 30) down to the mix's track bar.
    const moved = pointerMove(state, context(audioLayout, state, audio), { x: 675, y: 60 });
    expect(moved.state.drag?.kind === "nodes" ? moved.state.drag.insert : null).toMatchObject({ accepted: false });
  });

  it("only moves when Shift is held", () => {
    const result = dragTo("/n", onAB, { release: SHIFT, modifiers: NO_MODIFIERS });
    expect(result.transaction).toBeNull();
    const held = dragTo("/n", onAB, { modifiers: SHIFT });
    expect(held.hover).toBeNull();
    expect(held.transaction).toBeNull();
  });

  it("inserts a node whose input is wired, replacing that input", () => {
    const result = dragTo("/w", onAB);
    expect(result.hover).toEqual({ wire: { node: "/b", input: 0 }, accepted: true });
    expect(result.transaction).toEqual([
      { type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/w", input: 0 } },
      { type: "wire/connect", from: { node: "/w", output: 0 }, to: { node: "/b", input: 0 } },
    ]);
  });

  it("does not insert into a wire whose consumer feeds the dragged node, which would close a loop", () => {
    // /b feeds /w; the a → b wire's consumer is /b.
    const looped = graphOf({ ...graph.nodes }, [wire("/a", "/b"), wire("/c", "/d"), wire("/b", "/w")]);
    let state: GestureState = IDLE;
    state = pointerDown(state, context(layout, state, looped), body("/w"), NO_MODIFIERS).state;
    const moved = pointerMove(state, context(layout, state, looped), onAB);
    expect(moved.state.drag?.kind === "nodes" ? moved.state.drag.insert : "no drag").toBeNull();
  });

  it("does not insert a node with a wire out, a source, a sink or a multi-selection", () => {
    expect(dragTo("/o", onAB).transaction).toBeNull();
    expect(dragTo("/s", onAB).transaction).toBeNull();
    expect(dragTo("/k", onAB).transaction).toBeNull();
    const both = dragTo("/n", onAB, { start: { selection: selectNodes(["/n", "/k"], "/n"), drag: null } });
    expect(both.hover).toBeNull();
    expect(both.transaction).toBeNull();
  });

  it("inserts an Alt+drag copy of one node, keeping none of the original's place", () => {
    const duplicate = duplicateDrag(IDLE, context(layout, IDLE), insertTypes, "/", body("/w"));
    if (duplicate === null || duplicate.transaction === null) throw new Error("no duplicate");
    const copied = createStore({ graph, types: insertTypes });
    copied.dispatch(duplicate.transaction);
    // The copy /w1 keeps the original's input from /s.
    expect(copied.getGraph().wires).toContainEqual(wire("/s", "/w1"));
    const state = duplicate.state;
    const moved = pointerMove(state, context(duplicate.layout, state, copied.getGraph()), onAB);
    expect(moved.state.drag?.kind === "nodes" ? moved.state.drag.insert : null).toEqual({ wire: { node: "/b", input: 0 }, accepted: true });
    expect(pointerUp(moved.state, context(moved.layout, moved.state, copied.getGraph()), onAB).transaction).toEqual([
      { type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/w1", input: 0 } },
      { type: "wire/connect", from: { node: "/w1", output: 0 }, to: { node: "/b", input: 0 } },
    ]);
  });

  it("does not insert an Alt+drag copy of several nodes", () => {
    const start: GestureState = { selection: selectNodes(["/n", "/w"]), drag: null };
    const duplicate = duplicateDrag(start, context(layout, start), insertTypes, "/", body("/n"));
    expect(duplicate?.state.drag?.kind === "nodes" ? duplicate.state.drag.insertable : "no drag").toBe(false);
  });

  it("inserts nothing and records no history entry when Esc cancels mid-drag over a wire", () => {
    const store = createStore({ graph, types: insertTypes });
    const editorStore = createEditorStore({ store, types: insertTypes });
    let state: GestureState = pointerDown(IDLE, context(layout, IDLE), body("/n"), NO_MODIFIERS).state;
    const moved = pointerMove(state, context(layout, state), onAB);
    state = moved.state;
    expect(state.drag?.kind === "nodes" ? state.drag.insert : null).toEqual({ wire: { node: "/b", input: 0 }, accepted: true });
    expect(context(moved.layout, state).scene.wires.some((w) => w.insert !== null)).toBe(true);

    // Esc: the view drops the drag and lets go of the pointer, so the release that follows is not the gesture's.
    const cancelled = cancelDrag(state, context(moved.layout, state));
    expect(cancelled.transaction).toBeNull();
    expect(cancelled.state.drag).toBeNull();
    expect(cancelled.layout["/n"]).toEqual(layout["/n"]);
    expect(context(cancelled.layout, cancelled.state).scene.wires.every((w) => w.insert === null)).toBe(true);
    expect(pointerUp(cancelled.state, context(cancelled.layout, cancelled.state), onAB).transaction).toBeNull();
    expect(editorStore.canUndo()).toBe(false);
    expect(store.getGraph()).toBe(graph);
  });

  it("does nothing when released away from any wire", () => {
    expect(dragTo("/n", { x: 400, y: 50 }).transaction).toBeNull();
  });

  it("is one undo step with the move", () => {
    const result = dragTo("/n", onAB);
    expect(result.layout["/n"]).not.toEqual(layout["/n"]);
    // The same drag through the editor store, as the network view sends it.
    const store = createStore({ graph, types: insertTypes });
    const data = { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } };
    const editorStore = createEditorStore({ store, types: insertTypes, data });
    const none = { shift: false, alt: false, cmd: false };
    editorStore.dispatch({ type: "pointer/down", point: body("/n"), modifiers: none });
    editorStore.dispatch({ type: "pointer/move", point: onAB, modifiers: none });
    expect(editorStore.dispatch({ type: "pointer/up", point: onAB, modifiers: none }).ok).toBe(true);
    expect(store.getGraph().wires).toEqual(expect.arrayContaining([wire("/a", "/n"), wire("/n", "/b")]));
    expect(editorStore.getState().layout["/n"]).toEqual(result.layout["/n"]);

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph);
    expect(editorStore.getState().layout["/n"]).toEqual(layout["/n"]);
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("Tab on a selected wire", () => {
  it("creates the node under the cursor, inserted into the wire, and selects it", () => {
    const result = tabCreate({
      graph,
      types: insertTypes,
      nodeType: "test::filter::v1",
      network: "/",
      at: { x: 75, y: 115 },
      selection: selectWire({ node: "/b", input: 0 }),
      layout,
    });
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter1" },
      { type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/filter1", input: 0 } },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/b", input: 0 } },
    ]);
    expect(result.selection).toEqual(selectNode("/filter1"));
    expect(result.layout["/filter1"]).toEqual({ x: 75 - NODE_WIDTH / 2, y: 115 - NODE_HEIGHT / 2 });
    expect(applied(result.transaction).wires).toEqual(
      expect.arrayContaining([wire("/a", "/filter1"), wire("/filter1", "/b")]),
    );
  });
});

describe("Alt+click on a wire", () => {
  it("inserts a dot at the click point, in one transaction", () => {
    const result = dotOnWire(context(layout, IDLE), insertTypes, "/", onAB);
    expect(result?.transaction).toEqual([
      { type: "node/create", nodeType: "core::dot::v1", parent: "/", name: "dot1" },
      { type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/dot1", input: 0 } },
      { type: "wire/connect", from: { node: "/dot1", output: 0 }, to: { node: "/b", input: 0 } },
    ]);
    expect(result?.layout["/dot1"]).toEqual({ x: onAB.x - NODE_WIDTH / 2, y: onAB.y - NODE_HEIGHT / 2 });
    expect(result?.selection).toEqual(selectNode("/dot1"));
    applied(result?.transaction ?? []);
  });

  it("is nothing off a wire", () => {
    expect(dotOnWire(context(layout, IDLE), insertTypes, "/", body("/n"))).toBeNull();
    expect(dotOnWire(context(layout, IDLE), insertTypes, "/", { x: 900, y: 900 })).toBeNull();
  });
});

/** Dispatches one transaction as one entry; undo gives the graph back. */
function applied(transaction: readonly Command[]): Graph {
  const store = createStore({ graph, types: insertTypes });
  const editorStore = createEditorStore({ store, types: insertTypes });
  expect(editorStore.dispatch({ type: "graph/edit", commands: transaction }).ok).toBe(true);
  const after = store.getGraph();
  expect(editorStore.undo()).toBe(true);
  expect(store.getGraph()).toEqual(graph);
  expect(editorStore.canUndo()).toBe(false);
  return after;
}

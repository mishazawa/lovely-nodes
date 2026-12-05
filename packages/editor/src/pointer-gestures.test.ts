import { createStore, validate, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { NODE_HEIGHT, NODE_WIDTH, portOffsetX, type Point } from "./geometry.js";
import { IDLE, type GestureState } from "./gesture.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { scene, type Scene } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/*
 *   /src (0,0)        /s2 (200,0)
 *      |
 *   /f (0,100)        /o overlay (200,100), three inputs, display
 */
const graph = graphOf(
  { "/src": node("source"), "/s2": node("source"), "/f": node("filter"), "/o": node("overlay", { display: true }) },
  [wire("/src", "/f")],
);
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/s2": { x: 200, y: 0 },
  "/f": { x: 0, y: 100 },
  "/o": { x: 200, y: 100 },
};

const at = {
  body: (path: string): Point => offset(path, 60, 15),
  bypass: (path: string): Point => offset(path, 5, 15),
  display: (path: string): Point => offset(path, NODE_WIDTH - 5, 15),
  output: (path: string): Point => offset(path, NODE_WIDTH / 2, NODE_HEIGHT),
  input: (path: string, index: number, count: number): Point => offset(path, portOffsetX(index, count), 0),
  empty: { x: 600, y: 600 },
};

function offset(path: string, dx: number, dy: number): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no layout for ${path}`);
  return { x: position.x + dx, y: position.y + dy };
}

type Step = { readonly kind: "down" | "move" | "up"; readonly point: Point };
const down = (point: Point): Step => ({ kind: "down", point });
const move = (point: Point): Step => ({ kind: "move", point });
const up = (point: Point): Step => ({ kind: "up", point });

/** Plays pointer steps the way the network view does, rebuilding the scene after each. */
function play(steps: readonly Step[], start: GestureState = IDLE, from: Graph = graph) {
  let state = start;
  let current: Layout = layout;
  const transactions: (readonly Command[])[] = [];
  for (const step of steps) {
    const drawn = sceneFor(from, current, state);
    const context = { graph: from, scene: drawn, layout: current };
    const handler = step.kind === "down" ? pointerDown : step.kind === "move" ? pointerMove : pointerUp;
    const result = handler(state, context, step.point);
    state = result.state;
    current = result.layout;
    if (result.transaction !== null) transactions.push(result.transaction);
  }
  return { state, layout: current, transactions };
}

function sceneFor(from: Graph, current: Layout, state: GestureState): Scene {
  return scene({
    graph: from,
    types,
    layout: current,
    view: initialView(),
    selection: state.selection,
    problems: validate(from, types),
    wireDraft: state.drag?.kind === "wire" ? state.drag.draft : null,
  });
}

/** Dispatches each transaction to a store; checks one undo entry each and that undo restores the graph. */
function applied(transactions: readonly (readonly Command[])[]): Graph {
  const store = createStore({ graph, types });
  for (const transaction of transactions) {
    const result = store.dispatch(transaction);
    expect(result.ok).toBe(true);
  }
  const after = store.getGraph();
  for (const _ of transactions) expect(store.undo()).toBe(true);
  expect(store.canUndo()).toBe(false);
  expect(store.getGraph()).toEqual(graph);
  return after;
}

describe("select and move", () => {
  it("selects a node on press and moves it with no transaction", () => {
    const result = play([down(at.body("/s2")), move({ x: 300, y: 50 }), up({ x: 300, y: 50 })]);
    expect(result.state).toEqual({ selection: { node: "/s2", wire: null }, drag: null });
    expect(result.layout["/s2"]).toEqual({ x: 240, y: 35 });
    expect(result.layout["/src"]).toBe(layout["/src"]);
    expect(result.transactions).toEqual([]);
  });

  it("selects a wire by clicking it, dropping the node selection", () => {
    const start: GestureState = { selection: { node: "/s2", wire: null }, drag: null };
    const wireMiddle = { x: NODE_WIDTH / 2 + 3, y: 65 };
    const result = play([down(wireMiddle), up(wireMiddle)], start);
    expect(result.state.selection).toEqual({ node: null, wire: { node: "/f", input: 0 } });
    expect(result.transactions).toEqual([]);
  });

  it("clears the selection on empty space", () => {
    const start: GestureState = { selection: { node: "/s2", wire: null }, drag: null };
    const result = play([down(at.empty), up(at.empty)], start);
    expect(result.state.selection).toEqual({ node: null, wire: null });
    expect(result.transactions).toEqual([]);
  });
});

describe("flag boxes", () => {
  it("toggles bypass in one transaction", () => {
    const result = play([down(at.bypass("/f")), up(at.bypass("/f"))]);
    expect(result.transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "bypass", value: true }]]);
    expect(applied(result.transactions).nodes["/f"]?.flags.bypass).toBe(true);
  });

  it("toggles bypass off again", () => {
    const bypassed = graphOf({ ...graph.nodes, "/f": node("filter", { bypass: true }) }, [...graph.wires]);
    const result = play([down(at.bypass("/f"))], IDLE, bypassed);
    expect(result.transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "bypass", value: false }]]);
  });

  it("moves display in one transaction, and does nothing on the current holder", () => {
    const moved = play([down(at.display("/f")), up(at.display("/f"))]);
    expect(moved.transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "display", value: true }]]);
    expect(applied(moved.transactions).nodes["/f"]?.flags.display).toBe(true);
    expect(play([down(at.display("/o"))]).transactions).toEqual([]);
  });
});

describe("wiring", () => {
  it("wires an output to an input in one transaction", () => {
    const result = play([down(at.output("/s2")), move({ x: 260, y: 90 }), up(at.input("/o", 1, 3))]);
    expect(result.transactions).toEqual([
      [{ type: "wire/connect", from: { node: "/s2", output: 0 }, to: { node: "/o", input: 1 } }],
    ]);
    expect(applied(result.transactions).wires).toContainEqual(wire("/s2", "/o", 1));
  });

  it("shows the dragged wire as a draft that ends at the pointer", () => {
    const { state } = play([down(at.output("/s2")), move({ x: 260, y: 90 })]);
    const drawn = sceneFor(graph, layout, state);
    expect(drawn.draft?.start).toEqual(at.output("/s2"));
    expect(drawn.draft?.end).toEqual({ x: 260, y: 90 });
  });

  it("dropped on a node body, takes the first empty input", () => {
    const filled = graphOf(graph.nodes, [...graph.wires, wire("/src", "/o", 0)]);
    const result = play([down(at.output("/s2")), up(at.body("/o"))], IDLE, filled);
    expect(result.transactions).toEqual([
      [{ type: "wire/connect", from: { node: "/s2", output: 0 }, to: { node: "/o", input: 1 } }],
    ]);
  });

  it("dropped on a full node's body, replaces input 0", () => {
    const result = play([down(at.output("/s2")), up(at.body("/f"))]);
    expect(result.transactions).toEqual([
      [{ type: "wire/connect", from: { node: "/s2", output: 0 }, to: { node: "/f", input: 0 } }],
    ]);
  });

  it("does nothing when dropped on empty space, a node with no inputs, its own node or the same wire", () => {
    expect(play([down(at.output("/s2")), up(at.empty)]).transactions).toEqual([]);
    expect(play([down(at.output("/s2")), up(at.body("/src"))]).transactions).toEqual([]);
    expect(play([down(at.output("/f")), up(at.body("/f"))]).transactions).toEqual([]);
    expect(play([down(at.output("/src")), up(at.input("/f", 0, 1))]).transactions).toEqual([]);
  });

  it("re-wires a wire picked up by its input end in one transaction", () => {
    const result = play([down(at.input("/f", 0, 1)), move({ x: 250, y: 80 }), up(at.input("/o", 2, 3))]);
    expect(result.transactions).toEqual([
      [
        { type: "wire/disconnect", to: { node: "/f", input: 0 } },
        { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/o", input: 2 } },
      ],
    ]);
    const after = applied(result.transactions);
    expect(after.wires).toEqual([wire("/src", "/o", 2)]);
  });

  it("hides the picked-up wire while it is dragged", () => {
    const { state } = play([down(at.input("/f", 0, 1)), move({ x: 250, y: 80 })]);
    const drawn = sceneFor(graph, layout, state);
    expect(drawn.wires).toEqual([]);
    expect(drawn.draft?.start).toEqual(at.output("/src"));
  });

  it("disconnects a picked-up wire dropped on empty space", () => {
    const result = play([down(at.input("/f", 0, 1)), move(at.empty), up(at.empty)]);
    expect(result.transactions).toEqual([[{ type: "wire/disconnect", to: { node: "/f", input: 0 } }]]);
    expect(applied(result.transactions).wires).toEqual([]);
  });

  it("does nothing when a picked-up wire is put back on its own input or node", () => {
    expect(play([down(at.input("/f", 0, 1)), up(at.input("/f", 0, 1))]).transactions).toEqual([]);
    expect(play([down(at.input("/f", 0, 1)), up(at.body("/f"))]).transactions).toEqual([]);
  });

  it("does nothing when pressing an empty input", () => {
    const result = play([down(at.input("/o", 0, 3)), up(at.empty)]);
    expect(result.transactions).toEqual([]);
    expect(result.state.drag).toBeNull();
  });
});

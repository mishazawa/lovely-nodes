import { createStore, validate, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import { NODE_HEIGHT, NODE_WIDTH, portOffsetX, type Point } from "./geometry.js";
import { IDLE, NO_MODIFIERS, type GestureState, type Modifiers } from "./gesture.js";
import { layoutChange } from "./history.js";
import type { Layout } from "./layout.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { EMPTY_SELECTION, scene, type Scene } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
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
  lock: (path: string): Point => offset(path, 19, 15),
  template: (path: string): Point => offset(path, NODE_WIDTH - 19, 15),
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

type Step = { readonly kind: "down" | "move" | "up"; readonly point: Point; readonly modifiers?: Modifiers };
const down = (point: Point, modifiers: Modifiers = NO_MODIFIERS): Step => ({ kind: "down", point, modifiers });
const SHIFT: Modifiers = { shift: true, command: false };
const CMD: Modifiers = { shift: false, command: true };
const move = (point: Point): Step => ({ kind: "move", point });
const up = (point: Point): Step => ({ kind: "up", point });

/** Plays pointer steps the way the network view does, rebuilding the scene after each. */
function play(steps: readonly Step[], start: GestureState = IDLE, from: Graph = graph, startLayout: Layout = layout) {
  let state = start;
  let current: Layout = startLayout;
  const transactions: (readonly Command[])[] = [];
  for (const step of steps) {
    const drawn = sceneFor(from, current, state);
    const context = { graph: from, scene: drawn, layout: current };
    let result;
    if (step.kind === "down") result = pointerDown(state, context, step.point, step.modifiers);
    else if (step.kind === "move") result = pointerMove(state, context, step.point);
    else result = pointerUp(state, context, step.point);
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
function applied(transactions: readonly (readonly Command[])[], start: Graph = graph): Graph {
  const store = createStore({ graph: start, types });
  const editorStore = createEditorStore({ store, types });
  for (const transaction of transactions) {
    const result = editorStore.dispatch({ type: "graph/edit", commands: transaction });
    expect(result.ok).toBe(true);
  }
  const after = store.getGraph();
  for (const _ of transactions) expect(editorStore.undo()).toBe(true);
  expect(editorStore.canUndo()).toBe(false);
  expect(store.getGraph()).toEqual(start);
  return after;
}

describe("select and move", () => {
  it("selects a node on press and moves it with no transaction", () => {
    const result = play([down(at.body("/s2")), move({ x: 300, y: 50 }), up({ x: 300, y: 50 })]);
    expect(result.state).toEqual({ selection: selectNode("/s2"), drag: null });
    expect(result.layout["/s2"]).toEqual({ x: 240, y: 35 });
    expect(result.layout["/src"]).toBe(layout["/src"]);
    expect(result.transactions).toEqual([]);
  });

  it("selects a wire by clicking it, dropping the node selection", () => {
    const start: GestureState = { selection: selectNode("/s2"), drag: null };
    const wireMiddle = { x: NODE_WIDTH / 2 + 3, y: 65 };
    const result = play([down(wireMiddle), up(wireMiddle)], start);
    expect(result.state.selection).toEqual(selectWire({ node: "/f", input: 0 }));
    expect(result.transactions).toEqual([]);
  });

  it("clears the selection on empty space", () => {
    const start: GestureState = { selection: selectNode("/s2"), drag: null };
    const result = play([down(at.empty), up(at.empty)], start);
    expect(result.state.selection).toEqual(EMPTY_SELECTION);
    expect(result.transactions).toEqual([]);
  });
});

describe("multi-select clicks", () => {
  const both: GestureState = { selection: selectNodes(["/src", "/f"], "/f"), drag: null };

  it("adds a node with Shift+click, making it current", () => {
    const result = play([down(at.body("/s2"), SHIFT), up(at.body("/s2"))], { selection: selectNode("/src"), drag: null });
    expect(result.state.selection).toEqual({ nodes: ["/src", "/s2"], current: "/s2", wire: null });
  });

  it("drops a selected wire when Shift+click adds a node", () => {
    const result = play([down(at.body("/s2"), SHIFT), up(at.body("/s2"))], { selection: selectWire({ node: "/f", input: 0 }), drag: null });
    expect(result.state.selection).toEqual(selectNode("/s2"));
  });

  it("removes a node with Cmd+click, without moving anything", () => {
    const result = play([down(at.body("/f"), CMD), move({ x: 300, y: 300 }), up({ x: 300, y: 300 })], both);
    expect(result.state.selection).toEqual(selectNode("/src"));
    expect(result.layout).toBe(layout);
    const unselected = play([down(at.body("/s2"), CMD), up(at.body("/s2"))], both);
    expect(unselected.state.selection).toBe(both.selection);
  });

  it("selects only the clicked node when a selected node is clicked without a move", () => {
    const result = play([down(at.body("/src")), up(at.body("/src"))], both);
    expect(result.state.selection).toEqual(selectNode("/src"));
  });

  it("replaces the selection on a plain click of an unselected node", () => {
    expect(play([down(at.body("/s2")), up(at.body("/s2"))], both).state.selection).toEqual(selectNode("/s2"));
  });

  it("selects a wire alone, even with Shift", () => {
    const wireMiddle = { x: NODE_WIDTH / 2 + 3, y: 65 };
    expect(play([down(wireMiddle, SHIFT), up(wireMiddle)], both).state.selection).toEqual(selectWire({ node: "/f", input: 0 }));
  });

  it("keeps the selection on a Shift or Cmd click on empty space", () => {
    expect(play([down(at.empty, SHIFT), up(at.empty)], both).state.selection).toBe(both.selection);
    expect(play([down(at.empty, CMD), up(at.empty)], both).state.selection).toBe(both.selection);
  });
});

describe("moving a set", () => {
  const both: GestureState = { selection: selectNodes(["/src", "/f"], "/f"), drag: null };

  it("drags every selected node by the same amount, making the grabbed one current", () => {
    const result = play([down(at.body("/src")), move({ x: 110, y: 35 }), up({ x: 110, y: 35 })], both);
    expect(result.layout["/src"]).toEqual({ x: 50, y: 20 });
    expect(result.layout["/f"]).toEqual({ x: 50, y: 120 });
    expect(result.layout["/s2"]).toBe(layout["/s2"]);
    expect(result.state.selection).toEqual({ nodes: ["/src", "/f"], current: "/src", wire: null });
    expect(result.transactions).toEqual([]);
  });

  it("moves the set with a node just added by Shift", () => {
    const result = play([down(at.body("/s2"), SHIFT), move({ x: 260, y: 25 })], both);
    expect(result.layout["/s2"]).toEqual({ x: 200, y: 10 });
    expect(result.layout["/src"]).toEqual({ x: 0, y: 10 });
    expect(result.layout["/f"]).toEqual({ x: 0, y: 110 });
  });

  it("is one history entry: one undo puts every node back", () => {
    const pressed = play([down(at.body("/f")), move({ x: 100, y: 130 })], both);
    const drag = pressed.state.drag;
    if (drag?.kind !== "nodes") throw new Error("expected a node drag");
    // What the network view does on release.
    const change = layoutChange(drag.start, pressed.layout, drag.paths);
    if (change === null) throw new Error("expected a move");
    const editorStore = createEditorStore({
      store: createStore({ graph, types }),
      types,
      data: { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } },
    });
    expect(editorStore.dispatch({ type: "layout/move", positions: change.after }).ok).toBe(true);
    expect(editorStore.getState().layout).toEqual(pressed.layout);
    expect(editorStore.undo()).toBe(true);
    expect(editorStore.getState().layout).toEqual(layout);
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("box select", () => {
  const corner = { x: -20, y: -20 };
  // From `corner` this box touches /src and /f, not /s2 or /o.
  const across = { x: 100, y: 110 };

  it("takes every node the box touches, live while dragging, and never a wire", () => {
    const dragging = play([down(corner), move(across)], { selection: selectWire({ node: "/f", input: 0 }), drag: null });
    expect(dragging.state.drag?.kind).toBe("box");
    expect(dragging.state.selection).toEqual({ nodes: ["/f", "/src"], current: "/src", wire: null });
    const done = play([down(corner), move(across), up(across)]);
    expect(done.state).toEqual({ selection: { nodes: ["/f", "/src"], current: "/src", wire: null }, drag: null });
    expect(done.transactions).toEqual([]);
    expect(done.layout).toBe(layout);
  });

  it("keeps the current node when the box takes it again", () => {
    const result = play([down(corner), move(across), up(across)], { selection: selectNode("/f"), drag: null });
    expect(result.state.selection).toEqual({ nodes: ["/f", "/src"], current: "/f", wire: null });
  });

  it("adds with Shift and removes with Cmd", () => {
    const added = play([down(corner, SHIFT), move(across), up(across)], { selection: selectNode("/o"), drag: null });
    expect(added.state.selection).toEqual({ nodes: ["/o", "/f", "/src"], current: "/o", wire: null });
    const all: GestureState = { selection: selectNodes(["/src", "/s2", "/f", "/o"], "/src"), drag: null };
    const removed = play([down(corner, CMD), move(across), up(across)], all);
    expect(removed.state.selection).toEqual({ nodes: ["/s2", "/o"], current: "/o", wire: null });
  });

  it("clears the selection when a plain box takes nothing; a wire under it is not taken", () => {
    const start: GestureState = { selection: selectNode("/s2"), drag: null };
    const result = play([down({ x: 60, y: 40 }), move({ x: 90, y: 90 }), up({ x: 90, y: 90 })], start);
    expect(result.state.selection).toEqual(EMPTY_SELECTION);
  });

  it("goes back over nodes it no longer touches as the box shrinks", () => {
    const result = play([down(corner), move(across), move({ x: 100, y: 50 }), up({ x: 100, y: 50 })]);
    expect(result.state.selection).toEqual(selectNode("/src"));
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

  it("toggles template and lock on their own strips, beside bypass and display", () => {
    const templated = play([down(at.template("/f")), up(at.template("/f"))]);
    expect(templated.transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "template", value: true }]]);
    const alone = graphOf({ ...graph.nodes, "/f": node("filter", { template: true }) }, [...graph.wires]);
    expect(play([down(at.template("/f"))], IDLE, alone).transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "template", value: false }]]);
    const locked = graphOf({ ...graph.nodes, "/f": node("filter", { lock: true }) }, [...graph.wires]);
    expect(play([down(at.lock("/f"))], IDLE, locked).transactions).toEqual([[{ type: "flag/set", path: "/f", flag: "lock", value: false }]]);
  });

  it("moves template like display on a plain click, and adds it with Shift", () => {
    const templated = graphOf({ ...graph.nodes, "/o": node("filter", { template: true }) }, [...graph.wires]);
    expect(play([down(at.template("/f"))], IDLE, templated).transactions).toEqual([
      [
        { type: "flag/set", path: "/f", flag: "template", value: true },
        { type: "flag/set", path: "/o", flag: "template", value: false },
      ],
    ]);
    const shift = { ...NO_MODIFIERS, shift: true };
    expect(play([down(at.template("/f"), shift)], IDLE, templated).transactions).toEqual([
      [{ type: "flag/set", path: "/f", flag: "template", value: true }],
    ]);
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

/*
 *   /a (0,0)   /b (200,0)   /c (400,0)   /d (600,0)   /s audio (800,0)
 *
 *        /m merge (100,100): a, b, c         /x mix (500,100): one fixed video input, then audio tracks
 */
describe("multi-inputs", () => {
  const multiGraph = graphOf(
    {
      "/a": node("source"),
      "/b": node("source"),
      "/c": node("source"),
      "/d": node("source"),
      "/s": node("audio"),
      "/m": node("merge", { display: true }),
      "/x": node("mix"),
    },
    [wire("/a", "/m", 0), wire("/b", "/m", 1), wire("/c", "/m", 2)],
  );
  const multiLayout: Layout = {
    "/a": { x: 0, y: 0 },
    "/b": { x: 200, y: 0 },
    "/c": { x: 400, y: 0 },
    "/d": { x: 600, y: 0 },
    "/s": { x: 800, y: 0 },
    "/m": { x: 100, y: 100 },
    "/x": { x: 500, y: 100 },
  };

  function drawn(from: Graph = multiGraph) {
    return sceneFor(from, multiLayout, IDLE);
  }
  function outputOf(path: string): Point {
    const port = drawn().nodes.find((n) => n.path === path)?.outputs[0];
    if (port === undefined) throw new Error(`no output on ${path}`);
    return { x: port.x, y: port.y };
  }
  function endOf(path: string, input: number, from: Graph = multiGraph): Point {
    const port = drawn(from).nodes.find((n) => n.path === path)?.inputs[input];
    if (port === undefined) throw new Error(`no input ${input} on ${path}`);
    return { x: port.x, y: port.y };
  }
  function slotOf(path: string, from: Graph = multiGraph): Point {
    const slot = drawn(from).nodes.find((n) => n.path === path)?.multiInput?.slot;
    if (slot === undefined) throw new Error(`no multi-input on ${path}`);
    return slot;
  }
  function bodyOf(path: string): Point {
    const position = multiLayout[path];
    if (position === undefined) throw new Error(`no layout for ${path}`);
    return { x: position.x + 60, y: position.y + 15 };
  }
  function run(steps: readonly Step[], from: Graph = multiGraph) {
    return play(steps, IDLE, from, multiLayout);
  }
  /** Sources wired into `/m`, in input order. */
  function mergeOrder(after: Graph): string[] {
    const into = after.wires.filter((w) => w.to.node === "/m");
    return into.sort((p, q) => p.to.input - q.to.input).map((w) => w.from.node);
  }
  const connect = (from: string, to: string, input: number): Command => ({
    type: "wire/connect",
    from: { node: from, output: 0 },
    to: { node: to, input },
  });
  const disconnect = (to: string, input: number): Command => ({ type: "wire/disconnect", to: { node: to, input } });

  it("appends a wire dropped on the bar, in one transaction", () => {
    const result = run([down(outputOf("/d")), move({ x: 200, y: 90 }), up(slotOf("/m"))]);
    expect(result.transactions).toEqual([[connect("/d", "/m", 3)]]);
    expect(mergeOrder(applied(result.transactions, multiGraph))).toEqual(["/a", "/b", "/c", "/d"]);
  });

  it("appends a wire dropped on the body of a node with no empty fixed input", () => {
    expect(run([down(outputOf("/d")), up(bodyOf("/m"))]).transactions).toEqual([[connect("/d", "/m", 3)]]);
    const mixed = graphOf(multiGraph.nodes, [...multiGraph.wires, wire("/a", "/x", 0)]);
    expect(run([down(outputOf("/s")), up(bodyOf("/x"))], mixed).transactions).toEqual([[connect("/s", "/x", 1)]]);
  });

  it("fills an empty fixed input before appending to the multi-input", () => {
    expect(run([down(outputOf("/d")), up(bodyOf("/x"))]).transactions).toEqual([[connect("/d", "/x", 0)]]);
  });

  it("replaces the wire whose end it is dropped on", () => {
    const result = run([down(outputOf("/d")), up(endOf("/m", 1))]);
    expect(result.transactions).toEqual([[connect("/d", "/m", 1)]]);
    expect(mergeOrder(applied(result.transactions, multiGraph))).toEqual(["/a", "/d", "/c"]);
  });

  it("removes a wire picked up by its end and dropped on empty space; the list compacts", () => {
    const result = run([down(endOf("/m", 1)), move({ x: 700, y: 700 }), up({ x: 700, y: 700 })]);
    expect(result.transactions).toEqual([[disconnect("/m", 1)]]);
    const after = applied(result.transactions, multiGraph);
    expect(after.wires.filter((w) => w.to.node === "/m")).toEqual([wire("/a", "/m", 0), wire("/c", "/m", 1)]);
  });

  it("moves a picked-up wire to the end when it is dropped back on its own bar", () => {
    const result = run([down(endOf("/m", 0)), move({ x: 300, y: 80 }), up(slotOf("/m"))]);
    expect(result.transactions).toEqual([[disconnect("/m", 0), connect("/a", "/m", 2)]]);
    expect(mergeOrder(applied(result.transactions, multiGraph))).toEqual(["/b", "/c", "/a"]);
  });

  it("does nothing when the last wire is dropped back on its bar or its own end", () => {
    expect(run([down(endOf("/m", 2)), up(slotOf("/m"))]).transactions).toEqual([]);
    expect(run([down(endOf("/m", 2)), up(endOf("/m", 2))]).transactions).toEqual([]);
  });

  it("renumbers a drop on a later end of the same list for after the pick-up", () => {
    // Picking up a (input 0) shifts c from input 2 to 1; dropping on c's end replaces c.
    const result = run([down(endOf("/m", 0)), up(endOf("/m", 2))]);
    expect(result.transactions).toEqual([[disconnect("/m", 0), connect("/a", "/m", 1)]]);
    expect(mergeOrder(applied(result.transactions, multiGraph))).toEqual(["/b", "/a"]);
  });

  it("moves a wire from one multi-input to another in one transaction", () => {
    const result = run([down(endOf("/m", 1)), up(bodyOf("/x"))]);
    expect(result.transactions).toEqual([[disconnect("/m", 1), connect("/b", "/x", 0)]]);
  });

  it("selects the node when the bar is pressed between its ends", () => {
    const between = { x: (endOf("/m", 2).x + slotOf("/m").x) / 2, y: 100 };
    const result = run([down(between), up(between)]);
    expect(result.state.selection).toEqual(selectNode("/m"));
    expect(result.transactions).toEqual([]);
  });

  it("appends to an empty multi-input with no fixed inputs", () => {
    const empty = graphOf({ "/a": node("source"), "/m": node("merge") });
    const result = run([down(outputOf("/a")), up(slotOf("/m", empty))], empty);
    expect(result.transactions).toEqual([[connect("/a", "/m", 0)]]);
  });
});

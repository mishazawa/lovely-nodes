import { coreNodeTypes, createRegistry, createStore, DOT_TYPE, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes } from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES, itemsIn, type BoxesAndNotes } from "./boxes-notes.js";
import type { EditorData } from "./editor-section.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Point } from "./geometry.js";
import type { Intent, PointerModifiers } from "./intents.js";
import type { Layout } from "./layout.js";
import { selectNodes } from "./selection.js";
import { graphOf, node, subnet, types as testTypes, wire } from "./test/fixtures.js";
import { insertTypes as types } from "./test/insert-fixtures.js";

/*
 *   /a (0,0)        /p (400,0)       /n (800,0), unwired
 *     |               |
 *   /b (0,200)      /q (400,200)     /s (800,300), a subnet
 *     |
 *   /c (0,400)
 *
 * The p → q wire runs down x = 475.
 */
function sample(): Graph {
  return graphOf(
    {
      "/a": node("source"),
      "/b": node("filter"),
      "/c": node("filter", { display: true }),
      "/p": node("source"),
      "/q": node("filter"),
      "/n": node("filter"),
      "/s": subnet(),
    },
    [wire("/a", "/b"), wire("/b", "/c"), wire("/p", "/q")],
  );
}

const layout: Layout = {
  "/a": { x: 0, y: 0 },
  "/b": { x: 0, y: 200 },
  "/c": { x: 0, y: 400 },
  "/p": { x: 400, y: 0 },
  "/q": { x: 400, y: 200 },
  "/n": { x: 800, y: 0 },
  "/s": { x: 800, y: 300 },
};

/** A box around /p and /q. */
const boxed: BoxesAndNotes = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/p", "/q"], layout, { x: 0, y: 0 }).data;
const box1 = itemsIn(boxed, "/").boxes["box1"];
if (box1 === undefined) throw new Error("no box1");
const rect = box1.rect;

const NONE: PointerModifiers = { shift: false, alt: false, cmd: false };
const ALT: PointerModifiers = { ...NONE, alt: true };
const SHIFT: PointerModifiers = { ...NONE, shift: true };

const at = {
  body: (path: string): Point => offset(path, 60, 15),
  output: (path: string): Point => offset(path, 75, 30),
  /** On the p → q wire. */
  onPQ: { x: 476, y: 115 },
  empty: { x: -200, y: -200 },
  title: { x: rect.x + 60, y: rect.y + 11 },
  colour: { x: rect.x + rect.width - 11, y: rect.y + 11 },
  resize: { x: rect.x + rect.width - 4, y: rect.y + rect.height - 4 },
};

function offset(path: string, dx: number, dy: number): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no layout for ${path}`);
  return { x: position.x + dx, y: position.y + dy };
}

function wiresOf(graph: Graph): string[] {
  return graph.wires.map((each) => `${each.from.node}.${each.from.output} → ${each.to.node}.${each.to.input}`).sort();
}

function setup(options: { boxes?: BoxesAndNotes; coreTypes?: NodeTypeRegistry } = {}) {
  const store = createStore({ graph: sample(), types: options.coreTypes ?? types });
  const data: EditorData = { layout, boxes: options.boxes ?? EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } };
  const editorStore = createEditorStore({ store, types, data });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  let time = 0;
  const run = (intent: Intent) => editorStore.dispatch(intent);
  return {
    store,
    editorStore,
    seen,
    run,
    canUndo: (): boolean => editorStore.canUndo(),
    state: () => editorStore.getState(),
    gesture: () => editorStore.getGesture(),
    graph: () => store.getGraph(),
    down: (point: Point, modifiers: PointerModifiers = NONE) => run({ type: "pointer/down", point, modifiers }),
    move: (point: Point, modifiers: PointerModifiers = NONE) => {
      time += 10;
      return run({ type: "pointer/move", point, modifiers, time });
    },
    up: (point: Point, modifiers: PointerModifiers = NONE) => run({ type: "pointer/up", point, modifiers }),
    cancel: () => run({ type: "gesture/cancel" }),
    /** Four quick 40 px strokes left and right around `point`, every 10 ms. */
    shake(point: Point): void {
      for (const dx of [10, 20, 30, 40, 30, 20, 10, 0, -10, 0, 10, 20, 30, 40, 30, 20, 10, 0]) this.move({ x: point.x + dx, y: point.y });
    },
  };
}

describe("pointer gestures in the editor store", () => {
  it("a move: the gesture runs from press to release, then one entry that undo takes back", () => {
    const t = setup();
    t.down(at.body("/n"));
    expect(t.gesture()?.drag.kind).toBe("nodes");
    expect(t.gesture()?.before.layout).toBe(layout);
    expect(t.state().selection).toEqual(selectNodes(["/n"]));
    t.move({ x: 960, y: 65 });
    expect(t.state().layout["/n"]).toEqual({ x: 900, y: 50 });
    expect(t.seen.at(-1)?.gesture).not.toBeNull();
    expect(t.canUndo()).toBe(false);
    t.up({ x: 960, y: 65 });
    expect(t.gesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.state().layout["/n"]).toEqual({ x: 800, y: 0 });
    expect(t.editorStore.redo()).toBe(true);
    expect(t.state().layout["/n"]).toEqual({ x: 900, y: 50 });
  });

  it("a click on a node without a move selects it and makes no entry", () => {
    const t = setup();
    t.down(at.body("/n"));
    t.up(at.body("/n"));
    expect(t.state().selection).toEqual(selectNodes(["/n"]));
    expect(t.gesture()).toBeNull();
    expect(t.canUndo()).toBe(false);
  });

  it("a drop onto a wire after a shake: the shake's disconnects and heal, the connects and the move are one entry", () => {
    const t = setup();
    const graph = t.graph();
    t.down(at.body("/b"));
    t.shake(at.body("/b"));
    // The shake is only previewed: nothing is sent before the release.
    expect(t.graph()).toBe(graph);
    t.move(at.onPQ);
    t.up(at.onPQ);
    expect(wiresOf(t.graph())).toEqual(["/a.0 → /c.0", "/b.0 → /q.0", "/p.0 → /b.0"]);
    expect(t.state().layout["/b"]).toEqual({ x: 416, y: 100 });
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.graph()).toEqual(graph);
    expect(t.state().layout["/b"]).toEqual(layout["/b"]);
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("an Alt+drag duplicate cancelled with Esc: the graph, positions and selection are as before, no entry", () => {
    const t = setup();
    t.run({ type: "selection/set", nodes: ["/c"] });
    const graph = t.graph();
    const before = t.state();
    t.down(at.body("/b"), ALT);
    // The copy is made at once, selected and dragged.
    const copies = Object.keys(t.graph().nodes).filter((path) => graph.nodes[path] === undefined);
    expect(copies).toHaveLength(1);
    expect(t.state().selection.nodes).toEqual(copies);
    t.move({ x: 200, y: 300 });
    expect(t.cancel()).toEqual({ ok: true, message: null });
    expect(t.gesture()).toBeNull();
    expect(t.graph()).toEqual(graph);
    expect(t.state().layout).toEqual(before.layout);
    expect(t.state().selection).toEqual(before.selection);
    expect(t.canUndo()).toBe(false);
    // The release that follows is not the gesture's.
    t.up({ x: 200, y: 300 });
    expect(t.canUndo()).toBe(false);
  });

  it("an Alt+drag duplicate released: the copies and their move are one entry", () => {
    const t = setup();
    const graph = t.graph();
    t.down(at.body("/n"), ALT);
    t.move({ x: 960, y: 115 });
    t.up({ x: 960, y: 115 });
    const copy = Object.keys(t.graph().nodes).find((path) => graph.nodes[path] === undefined);
    expect(copy).toBeDefined();
    expect(t.state().layout[copy ?? ""]).toEqual({ x: 900, y: 100 });
    expect(t.state().layout["/n"]).toEqual(layout["/n"]);
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.graph()).toEqual(graph);
    expect(t.editorStore.redo()).toBe(true);
    expect(t.state().layout[copy ?? ""]).toEqual({ x: 900, y: 100 });
  });

  it("a wire drag from an output onto a node is one entry", () => {
    const t = setup();
    t.down(at.output("/p"));
    expect(t.gesture()?.drag.kind).toBe("wire");
    t.move({ x: 700, y: 10 });
    t.up(at.body("/n"));
    expect(wiresOf(t.graph())).toContain("/p.0 → /n.0");
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(wiresOf(t.graph())).not.toContain("/p.0 → /n.0");
  });

  it("a wire from an output let go of on empty space opens the Tab menu there; its pick is wired from that output, one entry", () => {
    const t = setup();
    t.run({ type: "selection/set", nodes: ["/a"] });
    t.down(at.output("/p"));
    t.move(at.empty);
    t.up(at.empty);
    expect(t.gesture()).toBeNull();
    expect(t.state().overlay).toEqual({ type: "tab-menu", at: at.empty, from: { node: "/p", output: 0 } });
    expect(t.canUndo()).toBe(false);
    // The wire hangs from /p to the menu until a pick or close.
    expect(t.editorStore.getScene().draft).not.toBeNull();

    t.run({ type: "node/add", nodeType: "test::filter::v1", at: at.empty, from: { node: "/p", output: 0 } });
    expect(t.state().overlay).toBeNull();
    expect(wiresOf(t.graph())).toContain("/p.0 → /filter1.0");
    expect(wiresOf(t.graph())).not.toContain("/a.0 → /filter1.0");
    expect(t.editorStore.undo()).toBe(true);
    expect(t.graph().nodes["/filter1"]).toBeUndefined();
    expect(t.canUndo()).toBe(false);
  });

  it("closing the Tab menu opened from a dragged wire makes nothing", () => {
    const t = setup();
    t.down(at.output("/p"));
    t.move(at.empty);
    t.up(at.empty);
    t.run({ type: "overlay/close" });
    expect(t.state().overlay).toBeNull();
    expect(t.editorStore.getScene().draft).toBeNull();
    expect(t.graph()).toEqual(sample());
    expect(t.canUndo()).toBe(false);
  });

  it("a wire picked up by its input end and let go of on empty space is disconnected, with no menu", () => {
    const t = setup();
    t.down(offset("/q", 75, 0));
    expect(t.gesture()?.drag.kind).toBe("wire");
    t.move(at.empty);
    t.up(at.empty);
    expect(t.state().overlay).toBeNull();
    expect(wiresOf(t.graph())).not.toContain("/p.0 → /q.0");
  });

  it("a Tab menu from a dragged wire follows a rename of its node and closes when the node goes", () => {
    const t = setup();
    t.run({ type: "overlay/tab-menu", at: at.empty, from: { node: "/p", output: 0 } });
    t.run({ type: "graph/edit", commands: [{ type: "node/rename", path: "/p", name: "pp" }] });
    expect(t.state().overlay).toEqual({ type: "tab-menu", at: at.empty, from: { node: "/pp", output: 0 } });
    t.run({ type: "graph/edit", commands: [{ type: "node/delete", path: "/pp" }] });
    expect(t.state().overlay).toBeNull();
  });

  it("refuses a Tab menu or a node/add from an output of a node not in the current network", () => {
    const t = setup();
    expect(t.run({ type: "overlay/tab-menu", at: at.empty, from: { node: "/gone", output: 0 } }).ok).toBe(false);
    expect(t.run({ type: "node/add", nodeType: "test::filter::v1", at: at.empty, from: { node: "/gone", output: 0 } }).ok).toBe(false);
    expect(t.graph()).toEqual(sample());
  });

  it("a selection box with Shift adds the nodes it touches; no entry", () => {
    const t = setup();
    t.run({ type: "selection/set", nodes: ["/n"] });
    t.down(at.empty, SHIFT);
    expect(t.gesture()?.drag.kind).toBe("box");
    t.move({ x: 100, y: 250 }, SHIFT);
    t.up({ x: 100, y: 250 }, SHIFT);
    expect([...t.state().selection.nodes].sort()).toEqual(["/a", "/b", "/n"]);
    expect(t.gesture()).toBeNull();
    expect(t.canUndo()).toBe(false);
  });

  it("the knife cuts the wires its stroke crosses, as one entry", () => {
    const t = setup();
    t.run({ type: "pointer/down", point: { x: 440, y: 115 }, modifiers: NONE, mode: "knife" });
    expect(t.gesture()?.drag.kind).toBe("knife");
    t.move({ x: 520, y: 115 });
    t.up({ x: 520, y: 115 });
    expect(wiresOf(t.graph())).toEqual(["/a.0 → /b.0", "/b.0 → /c.0"]);
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(wiresOf(t.graph())).toContain("/p.0 → /q.0");
  });

  it("the wire stroke wires the nodes it visits, as one entry", () => {
    const t = setup();
    t.run({ type: "pointer/down", point: { x: 390, y: 15 }, modifiers: NONE, mode: "wire-stroke" });
    expect(t.gesture()?.drag.kind).toBe("wireStroke");
    t.move({ x: 850, y: 15 });
    t.up({ x: 850, y: 15 });
    expect(wiresOf(t.graph())).toContain("/p.0 → /n.0");
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(wiresOf(t.graph())).not.toContain("/p.0 → /n.0");
  });

  it("moving a box takes its nodes along, as one entry", () => {
    const t = setup({ boxes: boxed });
    t.down(at.title);
    expect(t.state().selectedItem).toEqual({ type: "box", id: "box1" });
    t.move({ x: at.title.x + 50, y: at.title.y + 30 });
    t.up({ x: at.title.x + 50, y: at.title.y + 30 });
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.rect).toEqual({ ...rect, x: rect.x + 50, y: rect.y + 30 });
    expect(t.state().layout["/p"]).toEqual({ x: 450, y: 30 });
    expect(t.state().layout["/q"]).toEqual({ x: 450, y: 230 });
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.rect).toEqual(rect);
    expect(t.state().layout["/p"]).toEqual(layout["/p"]);
  });

  it("resizing a box by its corner is one entry", () => {
    const t = setup({ boxes: boxed });
    t.down(at.resize);
    t.move({ x: at.resize.x + 40, y: at.resize.y + 20 });
    t.up({ x: at.resize.x + 40, y: at.resize.y + 20 });
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.rect).toEqual({ ...rect, width: rect.width + 40, height: rect.height + 20 });
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.rect).toEqual(rect);
  });

  it("a click on a box's colour swatch is one-shot: no gesture, one entry", () => {
    const t = setup({ boxes: boxed });
    t.down(at.colour);
    expect(t.gesture()).toBeNull();
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.colour).not.toBe(box1.colour);
    expect(t.canUndo()).toBe(true);
    t.up(at.colour);
    expect(t.editorStore.undo()).toBe(true);
    expect(itemsIn(t.state().boxes, "/").boxes["box1"]?.colour).toBe(box1.colour);
    expect(t.canUndo()).toBe(false);
  });

  it("an Alt+click on a wire inserts a dot on release, selected, as one entry", () => {
    const t = setup();
    const graph = t.graph();
    t.down(at.onPQ, ALT);
    expect(t.gesture()?.drag).toEqual({ kind: "dot", point: at.onPQ });
    expect(t.graph()).toBe(graph);
    t.up(at.onPQ);
    const dot = Object.keys(t.graph().nodes).find((path) => t.graph().nodes[path]?.type === DOT_TYPE);
    expect(dot).toBeDefined();
    expect(wiresOf(t.graph())).toEqual(expect.arrayContaining([`/p.0 → ${dot}.0`, `${dot}.0 → /q.0`]));
    expect(t.state().selection.nodes).toEqual([dot]);
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.graph()).toEqual(graph);
  });

  it("a double-click enters the subnet under it; elsewhere it changes nothing", () => {
    const t = setup();
    const before = t.state();
    expect(t.run({ type: "pointer/double", point: at.empty })).toEqual({ ok: true, message: null });
    expect(t.state()).toBe(before);
    t.run({ type: "pointer/double", point: at.body("/s") });
    expect(t.state().navigation.network).toBe("/s");
  });

  it("a double-click on a node's name opens its name editor", () => {
    const t = setup();
    t.run({ type: "pointer/double", point: offset("/n", 165, 15) });
    expect(t.state().overlay).toEqual({ type: "text-editor", target: { type: "node-name", path: "/n" } });
    expect(t.canUndo()).toBe(false);
  });

  it("a right-click opens the node menu on a node and the Tab menu on empty space, dropping a selected wire", () => {
    const t = setup();
    t.run({ type: "pointer/context", point: at.body("/n") });
    expect(t.state().overlay).toEqual({ type: "node-menu", path: "/n", at: at.body("/n") });
    t.down(at.onPQ);
    expect(t.state().selection.wire).toEqual({ node: "/q", input: 0 });
    t.run({ type: "pointer/context", point: at.empty });
    expect(t.state().overlay).toEqual({ type: "tab-menu", at: at.empty });
    expect(t.state().selection.wire).toBeNull();
    expect(t.canUndo()).toBe(false);
  });
});

describe("the gesture owns the editor", () => {
  it("refuses an intent that is not the gesture's, and undo and redo, with a message; the gesture goes on", () => {
    const t = setup();
    t.down(at.body("/n"));
    t.move({ x: 900, y: 50 });
    const state = t.state();
    const gesture = t.gesture();
    const refused = t.run({ type: "selection/all" });
    expect(refused.ok).toBe(false);
    expect(refused.message).not.toBeNull();
    expect(t.seen.at(-1)).toMatchObject({ events: [], message: refused.message });
    expect(t.run({ type: "pointer/down", point: at.body("/a"), modifiers: NONE }).ok).toBe(false);
    expect(t.run({ type: "graph/edit", commands: [{ type: "node/delete", path: "/a" }] }).ok).toBe(false);
    expect(t.editorStore.undo()).toBe(false);
    expect(t.editorStore.redo()).toBe(false);
    expect(t.state()).toBe(state);
    expect(t.gesture()).toBe(gesture);
    expect(t.graph().nodes["/a"]).toBeDefined();
    t.up({ x: 900, y: 50 });
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
  });

  it("accepts view/zoom (and pan) during a drag", () => {
    const t = setup();
    t.down(at.body("/n"));
    expect(t.run({ type: "view/zoom", at: { x: 0, y: 0 }, factor: 2 })).toEqual({ ok: true, message: null });
    expect(t.state().navigation.views["/"]?.scale).toBe(2);
    expect(t.run({ type: "view/pan", by: { x: 10, y: 0 } }).ok).toBe(true);
    expect(t.gesture()?.drag.kind).toBe("nodes");
    t.move({ x: 960, y: 65 });
    t.up({ x: 960, y: 65 });
    expect(t.state().layout["/n"]).toEqual({ x: 900, y: 50 });
    // Navigation is not in the history: the entry holds the move only.
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.state().navigation.views["/"]?.scale).toBe(2);
  });

  it("a refused release leaves no gesture and an entry for the move", () => {
    // Core's types give the filter no input, so the drop's connects are refused.
    const coreTypes = createRegistry(
      Object.values(types).map((type) => (type.type === "test::filter::v1" ? { ...type, inputs: [] } : type)),
    );
    const t = setup({ coreTypes });
    t.down(at.body("/n"));
    t.move(at.onPQ);
    const result = t.up(at.onPQ);
    expect(result.ok).toBe(false);
    expect(result.message).not.toBeNull();
    expect(t.gesture()).toBeNull();
    expect(wiresOf(t.graph())).toContain("/p.0 → /q.0");
    expect(t.state().layout["/n"]).toEqual({ x: 416, y: 100 });
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.state().layout["/n"]).toEqual(layout["/n"]);
  });

  it("a foreign store.dispatch during a drag completes it: one entry, no gesture, a later cancel does nothing", () => {
    const t = setup();
    t.down(at.body("/n"));
    t.move({ x: 960, y: 65 });
    expect(t.store.dispatch([{ type: "flag/set", path: "/a", flag: "bypass", value: true }]).ok).toBe(true);
    expect(t.gesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    expect(t.canUndo()).toBe(true);
    const state = t.state();
    expect(state.layout["/n"]).toEqual({ x: 900, y: 50 });
    expect(t.cancel()).toEqual({ ok: true, message: null });
    expect(t.move({ x: 1000, y: 65 })).toEqual({ ok: true, message: null });
    expect(t.up({ x: 1000, y: 65 })).toEqual({ ok: true, message: null });
    expect(t.state()).toBe(state);
    expect(t.canUndo()).toBe(true);
    // The entry is the move: undo puts /n back and leaves the foreign change.
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(t.state().layout["/n"]).toEqual(layout["/n"]);
    expect(t.graph().nodes["/a"]?.flags.bypass).toBe(true);
  });

  it("a foreign change during an Alt+drag duplicate keeps the copies as one entry", () => {
    const t = setup();
    const graph = t.graph();
    t.down(at.body("/n"), ALT);
    t.store.dispatch([{ type: "flag/set", path: "/a", flag: "bypass", value: true }]);
    expect(t.gesture()).toBeNull();
    expect(t.canUndo()).toBe(true);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.canUndo()).toBe(false);
    expect(Object.keys(t.graph().nodes).sort()).toEqual(Object.keys(graph.nodes).sort());
  });

  it("a foreign replace drops the gesture: no entry", () => {
    const t = setup();
    t.down(at.body("/n"));
    t.move({ x: 960, y: 65 });
    t.store.replace(sample());
    expect(t.gesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    expect(t.state().layout["/n"]).toEqual(layout["/n"]);
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("cancel without a gesture does nothing", () => {
    const t = setup();
    const state = t.state();
    expect(t.cancel()).toEqual({ ok: true, message: null });
    expect(t.state()).toBe(state);
    expect(t.seen).toHaveLength(0);
  });

  it("a cancelled selection box gives back the selection from before it", () => {
    const t = setup();
    t.run({ type: "selection/set", nodes: ["/n"] });
    t.down(at.empty);
    t.move({ x: 100, y: 250 });
    expect([...t.state().selection.nodes].sort()).toEqual(["/a", "/b"]);
    t.cancel();
    expect(t.state().selection).toEqual(selectNodes(["/n"]));
  });

  it("the shake option of the editor store sets when a drag counts as a shake", () => {
    const store = createStore({ graph: sample(), types });
    const editorStore = createEditorStore({
      store,
      types,
      data: { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } },
      shake: { reversals: 100 },
    });
    editorStore.dispatch({ type: "pointer/down", point: at.body("/b"), modifiers: NONE });
    let time = 0;
    for (const dx of [10, 20, 30, 40, 30, 20, 10, 0, -10, 0, 10, 20, 30, 40, 30, 20, 10, 0]) {
      time += 10;
      editorStore.dispatch({ type: "pointer/move", point: { x: at.body("/b").x + dx, y: at.body("/b").y }, modifiers: NONE, time });
    }
    const drag = editorStore.getGesture()?.drag;
    expect(drag?.kind === "nodes" ? drag.loose ?? null : "no drag").toBeNull();
  });
});

describe("Alt without a dot type", () => {
  it("an Alt+press on a wire is an ordinary press (it selects the wire) when dots are not registered", () => {
    const noDots = createRegistry([...Object.values(testTypes), ...coreNodeTypes.filter((type) => type.type !== DOT_TYPE)]);
    const store = createStore({ graph: sample(), types: noDots });
    const data: EditorData = { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } };
    const editorStore = createEditorStore({ store, types: noDots, data });
    editorStore.dispatch({ type: "pointer/down", point: at.onPQ, modifiers: ALT });
    expect(editorStore.getGesture()).toBeNull();
    expect(editorStore.getState().selection.wire).toEqual({ node: "/q", input: 0 });
  });
});

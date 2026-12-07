/*
 * PROTOTYPE — throwaway, never merges into develop (mishazawa/lovely-nodes#158).
 * The hard cases for the entry-building pipeline, headless.
 */
import { createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { BoxesAndNotes } from "../boxes-notes.js";
import type { Point } from "../geometry.js";
import type { Layout } from "../layout.js";
import { EMPTY_SELECTION } from "../scene.js";
import { selectNode, selectNodes } from "../selection.js";
import { graphOf, node, wire } from "../test/fixtures.js";
import { insertTypes } from "../test/insert-fixtures.js";
import { initialView } from "../view.js";
import type { EditorState } from "./editor-state.js";
import { createEditorStore, type EditorNotice } from "./editor-store.js";
import { altPress, cancel, collapse, move, press, release, toggleBypass } from "./steps.js";

/*
 *   /a (0,0)       /p (400,0)
 *     |              |            /n (800,0)
 *  [box1: /b]      /q (400,200)
 *   /b (0,200)
 *     |
 *   /c (0,400)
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
const boxes: BoxesAndNotes = {
  "/": {
    boxes: { box1: { rect: { x: -20, y: 170, width: 200, height: 80 }, title: "b", colour: "#5b6573", collapsed: false } },
    notes: {},
    members: { "/b": "box1" },
  },
};
const initial: EditorState = { layout, boxes, navigation: initialView(), selection: EMPTY_SELECTION, selectedItem: null };

function body(path: string): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no layout for ${path}`);
  return { x: position.x + 60, y: position.y + 15 };
}

/** On the p → q wire. */
const onPQ: Point = { x: 476, y: 115 };

function wiresOf(from: Graph): string[] {
  return from.wires.map((each) => `${each.from.node}.${each.from.output} → ${each.to.node}.${each.to.input}`).sort();
}

function setup(state: EditorState = initial) {
  const core = createStore({ graph, types: insertTypes });
  const editor = createEditorStore(core, insertTypes, state);
  const notices: EditorNotice[] = [];
  editor.subscribe((notice) => notices.push(notice));
  let time = 0;
  return {
    core,
    editor,
    notices,
    at(point: Point): void {
      time += 10;
      editor.apply(move(point, time));
    },
    shake(point: Point): void {
      for (const dx of [10, 20, 30, 40, 30, 20, 10, 0, -10, 0, 10, 20, 30, 40, 30, 20, 10, 0]) this.at({ x: point.x + dx, y: point.y });
    },
  };
}

describe("PROTOTYPE editor store: shaken out of a box and dropped onto a wire", () => {
  it("is one entry with a graph part, a layout part and a boxes part; undo and redo", () => {
    const view = setup();
    view.editor.apply(press(body("/b")));
    expect(view.editor.getGesture()?.drag.kind).toBe("nodes");
    view.shake(body("/b"));
    view.at(onPQ);
    expect(view.core.getGraph()).toBe(graph); // the shake is a preview: nothing sent yet
    view.editor.apply(release(onPQ));

    const after = view.core.getGraph();
    expect(wiresOf(after)).toEqual(["/a.0 → /c.0", "/b.0 → /q.0", "/p.0 → /b.0"]);
    expect(view.editor.getState().layout["/b"]).not.toEqual(layout["/b"]);
    expect(view.editor.getState().boxes["/"]?.members["/b"]).toBeUndefined();

    const { undo } = view.editor.getHistory();
    expect(undo).toHaveLength(1);
    const entry = undo[0];
    expect(entry?.graph).not.toBeNull();
    expect(entry?.before.layout["/b"]).toEqual(layout["/b"]);
    expect(entry?.before.boxes["/"]?.members["/b"]).toBe("box1");
    expect(entry?.after.boxes["/"]?.members["/b"]).toBeUndefined();

    expect(view.editor.undo()).toBe(true);
    expect(view.core.getGraph()).toEqual(graph);
    expect(view.editor.getState().layout).toEqual(layout);
    expect(view.editor.getState().boxes).toEqual(boxes);

    expect(view.editor.redo()).toBe(true);
    expect(view.core.getGraph()).toEqual(after);
    expect(view.editor.getState().boxes["/"]?.members["/b"]).toBeUndefined();
    expect(view.editor.getState().layout["/b"]).toEqual(entry?.after.layout["/b"]);
  });

  it("marks every in-progress notification as gesture and only the release as committed", () => {
    const view = setup();
    view.editor.apply(press(body("/b")));
    view.shake(body("/b"));
    view.editor.apply(release(onPQ));
    const phases = view.notices.map((notice) => notice.phase);
    expect(phases.slice(0, -1).every((phase) => phase === "gesture")).toBe(true);
    expect(phases.at(-1)).toBe("committed");
  });
});

describe("PROTOTYPE editor store: Alt+drag duplicate cancelled with Esc", () => {
  it("takes the copies back, returns to before and leaves nothing to undo", () => {
    const start: EditorState = { ...initial, selection: selectNode("/b") };
    const view = setup(start);
    view.editor.apply(altPress(body("/b")));
    expect(Object.keys(view.core.getGraph().nodes)).toContain("/b1"); // the copy is sent at once
    expect(view.notices.at(-1)?.phase).toBe("gesture");
    view.at({ x: 300, y: 300 });
    view.at({ x: 320, y: 320 });

    view.editor.apply(cancel());
    expect(view.core.getGraph()).toEqual(graph);
    expect(view.editor.getGesture()).toBeNull();
    expect(view.editor.getState().layout).toEqual(layout);
    expect(view.editor.getState().selection).toEqual(selectNode("/b"));
    expect(view.editor.getState().boxes).toEqual(boxes);
    expect(view.editor.getHistory().undo).toHaveLength(0);
    expect(view.notices.at(-1)?.phase).toBe("committed");
  });
});

describe("PROTOTYPE editor store: a foreign dispatch during a duplicate", () => {
  it("completes the gesture as it is: one entry, a later cancel does nothing", () => {
    const view = setup({ ...initial, selection: selectNode("/b") });
    view.editor.apply(altPress(body("/b")));
    view.at({ x: 300, y: 300 });
    const moved = view.editor.getState().layout["/b1"];

    expect(view.core.dispatch([{ type: "flag/set", path: "/p", flag: "bypass", value: true }]).ok).toBe(true);
    expect(view.editor.getGesture()).toBeNull();
    expect(view.editor.getHistory().undo).toHaveLength(1);
    expect(view.notices.at(-1)?.phase).toBe("committed");

    const graphNow = view.core.getGraph();
    view.editor.apply(cancel());
    view.editor.apply(move({ x: 500, y: 500 }, 1000));
    view.editor.apply(release({ x: 500, y: 500 }));
    expect(view.core.getGraph()).toBe(graphNow);
    expect(view.editor.getState().layout["/b1"]).toEqual(moved);
    expect(view.editor.getHistory().undo).toHaveLength(1);

    // Undo takes the copy away and keeps the foreign change.
    expect(view.editor.undo()).toBe(true);
    expect(view.core.getGraph().nodes["/b1"]).toBeUndefined();
    expect(view.core.getGraph().nodes["/p"]?.flags.bypass).toBe(true);
    expect(view.editor.getState().layout).toEqual(layout);
  });

  it("tells its own batch from a foreign one queued inside its dispatch (no listener order)", () => {
    const core = createStore({ graph, types: insertTypes });
    // Subscribed first: answers every editor batch with a foreign dispatch of its own.
    let answered = false;
    core.subscribe((batch) => {
      if (answered || batch.source !== "dispatch") return;
      answered = true;
      core.dispatch([{ type: "flag/set", path: "/n", flag: "bypass", value: true }]);
    });
    const editor = createEditorStore(core, insertTypes, { ...initial, selection: selectNode("/b") });
    editor.apply(altPress(body("/b")));
    // The foreign change arrived during the press: the duplicate completed at once.
    expect(editor.getGesture()).toBeNull();
    expect(editor.getHistory().undo).toHaveLength(1);
    expect(core.getGraph().nodes["/n"]?.flags.bypass).toBe(true);
  });

  it("recognises its own batch delivered late (dispatched from inside a core listener)", () => {
    const core = createStore({ graph, types: insertTypes });
    let editor: ReturnType<typeof createEditorStore> | null = null;
    let reacted = false;
    core.subscribe((batch) => {
      if (reacted || batch.source !== "dispatch") return;
      reacted = true;
      editor?.apply(toggleBypass("/q"));
    });
    editor = createEditorStore(core, insertTypes, initial);
    let notified = 0;
    editor.subscribe(() => notified++);
    core.dispatch([{ type: "flag/set", path: "/n", flag: "bypass", value: true }]);
    // One entry: the editor's own toggle; the foreign change is not recorded and the own batch not mistaken for foreign.
    expect(editor.getHistory().undo).toHaveLength(1);
    expect(notified).toBe(2); // its own step once, the foreign change once; its own batch is not followed twice
    expect(editor.undo()).toBe(true);
    expect(core.getGraph().nodes["/q"]?.flags.bypass ?? false).toBe(false);
    expect(core.getGraph().nodes["/n"]?.flags.bypass).toBe(true);
  });
});

describe("PROTOTYPE editor store: collapse (ordering of follow and the step's own positions)", () => {
  it("keeps the children's positions, places the new nodes, and undo puts the box membership back", () => {
    const view = setup({ ...initial, selection: selectNodes(["/a", "/b"], "/b") });
    expect(view.editor.apply(collapse())).toBe(true);
    const subnet = view.editor.getState().selection.current;
    if (subnet === null) throw new Error("no subnet selected");
    const state = view.editor.getState();
    expect(state.layout[`${subnet}/a`]).toEqual(layout["/a"]);
    expect(state.layout[`${subnet}/b`]).toEqual(layout["/b"]);
    expect(state.layout[subnet]).toBeDefined();
    expect(state.boxes["/"]?.members["/b"]).toBeUndefined();
    const collapsed = view.core.getGraph();

    expect(view.editor.undo()).toBe(true);
    expect(view.core.getGraph()).toEqual(graph);
    expect(view.editor.getState().boxes).toEqual(boxes);
    expect(view.editor.getState().layout["/a"]).toEqual(layout["/a"]);

    expect(view.editor.redo()).toBe(true);
    expect(view.core.getGraph()).toEqual(collapsed);
    expect(view.editor.getState().layout[`${subnet}/b`]).toEqual(layout["/b"]);
  });

  it("is refused while a gesture runs", () => {
    const view = setup({ ...initial, selection: selectNodes(["/a", "/b"], "/b") });
    view.editor.apply(press(body("/b")));
    view.editor.apply(collapse());
    expect(view.core.getGraph()).toBe(graph);
    expect(view.notices.at(-1)?.message?.isProblem).toBe(true);
  });
});

import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createNote } from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { editorScene } from "./editor-scene.js";
import { initialEditorState, type EditorState } from "./editor-state.js";
import type { Drag } from "./gesture.js";
import type { PointerIntent, PointerModifiers } from "./intents.js";
import { pointerStep } from "./pointer-steps.js";
import { DEFAULT_SHAKE } from "./shake.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { insertTypes as types } from "./test/insert-fixtures.js";

/*
 *   /a (0,0)
 *     |          note1 at (300,0), 200 × 100
 *   /b (0,100)
 */
const graph: Graph = graphOf({ "/a": node("source"), "/b": node("filter") }, [wire("/a", "/b")]);
const note = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 300, y: 0 });
const start: EditorState = initialEditorState(graph, {
  layout: { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 100 } },
  boxes: note.data,
  navigation: { network: "/", views: {} },
});
const NONE: PointerModifiers = { shift: false, alt: false, cmd: false };
const noteRect = (): { x: number; y: number } => {
  const rect = start.boxes["/"]?.notes[note.id]?.rect;
  if (rect === undefined) throw new Error("no note");
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
};

function step(intent: PointerIntent, state: EditorState = start, drag: Drag | null = null) {
  const scene = editorScene({ state, drag, graph, types, problems: [] });
  return pointerStep({ state, drag, graph, types, scene, shake: DEFAULT_SHAKE }, intent);
}

describe("pointer steps", () => {
  it("a press with the knife mode starts the knife wherever it lands, even on a node", () => {
    const result = step({ type: "pointer/down", point: { x: 60, y: 15 }, modifiers: NONE, mode: "knife" });
    expect(result.drag?.kind).toBe("knife");
    expect(result.state.selection).toBe(start.selection);
    expect(result.transaction).toBeNull();
  });

  it("a press with the wire-stroke mode starts the wire stroke", () => {
    expect(step({ type: "pointer/down", point: { x: 60, y: 15 }, modifiers: NONE, mode: "wire-stroke" }).drag?.kind).toBe("wireStroke");
  });

  it("a press on a flag is one-shot: its transaction, no drag", () => {
    const result = step({ type: "pointer/down", point: { x: 5, y: 15 }, modifiers: NONE });
    expect(result.drag).toBeNull();
    expect(result.transaction).toEqual([{ type: "flag/set", path: "/a", flag: "bypass", value: true }]);
  });

  it("a double-click on a note's body opens its text editor, not while one is open", () => {
    const opened = step({ type: "pointer/double", point: noteRect() });
    expect(opened.state.overlay).toEqual({ type: "text-editor", target: { type: "note", id: note.id } });
    expect(opened.drag).toBeNull();
    const already = step({ type: "pointer/double", point: noteRect() }, opened.state);
    expect(already.state).toBe(opened.state);
  });

  it("a move or a release without a drag changes nothing", () => {
    expect(step({ type: "pointer/move", point: { x: 1, y: 1 }, modifiers: NONE }).state).toBe(start);
    expect(step({ type: "pointer/up", point: { x: 1, y: 1 }, modifiers: NONE }).state).toBe(start);
  });

  it("a right-click on a wire or a note does nothing", () => {
    expect(step({ type: "pointer/context", point: noteRect() }).state).toBe(start);
  });
});

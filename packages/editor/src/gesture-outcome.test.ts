import { describe, expect, it } from "vitest";
import { initialEditorState } from "./editor-state.js";
import { gestureStateOf, withGestureOutcome } from "./gesture-outcome.js";
import { selectNode } from "./selection.js";
import { graphOf, node } from "./test/fixtures.js";

const graph = graphOf({ "/a": node("source"), "/b": node("source") });
const state = { ...initialEditorState(graph), selection: selectNode("/a"), selectedItem: { type: "box" as const, id: "box1" } };

describe("gestureStateOf", () => {
  it("takes the selection and the selected item from the state, the drag and the hold key from the view", () => {
    expect(gestureStateOf(state, null, "knife")).toEqual({ selection: state.selection, drag: null, item: state.selectedItem, hold: "knife" });
    expect(gestureStateOf(state, null, undefined).hold).toBeNull();
  });
});

describe("withGestureOutcome", () => {
  it("returns the state itself when the step changed nothing", () => {
    const gesture = gestureStateOf(state, null, null);
    expect(withGestureOutcome(state, { gesture, layout: state.layout, boxes: state.boxes })).toBe(state);
    expect(withGestureOutcome(state, { gesture: { ...gesture, item: { type: "box", id: "box1" } } })).toBe(state);
  });

  it("takes the selection, layout and boxes the step gives", () => {
    const layout = { ...state.layout, "/a": { x: 1, y: 2 } };
    const boxes = { "/": { boxes: {}, notes: {}, members: {} } };
    const next = withGestureOutcome(state, { gesture: { selection: selectNode("/b"), drag: null, item: state.selectedItem }, layout, boxes });
    expect(next.selection).toEqual(selectNode("/b"));
    expect(next.layout).toBe(layout);
    expect(next.boxes).toBe(boxes);
    expect(next.selectedItem).toBe(state.selectedItem);
  });

  it("a gesture state built without an item selects no box or note", () => {
    const next = withGestureOutcome(state, { gesture: { selection: state.selection, drag: null } });
    expect(next.selectedItem).toBeNull();
    expect(next.selection).toBe(state.selection);
  });
});

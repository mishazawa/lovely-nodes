import { applyTransaction, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { initialEditorState, type EditorState } from "./editor-state.js";
import { followEvents } from "./follow-events.js";
import type { Drag } from "./gesture.js";
import { cancelledState, completionUndo, gestureEntry, startGesture, steppedGesture, undoOfSent } from "./gesture-phases.js";
import { selectNode } from "./selection.js";
import { graphOf, node, types } from "./test/fixtures.js";

const graph: Graph = graphOf({ "/a": node("source"), "/b": node("filter") });
const start: EditorState = {
  ...initialEditorState(graph, {
    layout: { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 100 } },
    boxes: EMPTY_BOXES_AND_NOTES,
    navigation: { network: "/", views: {} },
  }),
  selection: selectNode("/b"),
};
const drag: Drag = { kind: "knife", stroke: [{ x: 0, y: 0 }], cut: [] };

function run(on: Graph, commands: readonly Command[]) {
  const result = applyTransaction(on, commands, types);
  if (!result.ok) throw new Error(result.error.type);
  return result;
}

describe("gesture phases", () => {
  it("takes `before` at the press: positions, boxes and notes, selection", () => {
    const gesture = startGesture(start, drag, null);
    expect(gesture.before).toEqual({ layout: start.layout, boxes: start.boxes, selection: start.selection, selectedItem: null });
    expect(gesture.sent).toEqual([]);
  });

  it("undoes what was sent last first, after the release's own inverse", () => {
    const first: Command[] = [{ type: "node/delete", path: "/x" }];
    const second: Command[] = [{ type: "node/delete", path: "/y" }];
    const release: Command[] = [{ type: "node/delete", path: "/z" }];
    const gesture = steppedGesture(startGesture(start, drag, first), drag, second);
    expect(undoOfSent(gesture.sent)).toEqual([...second, ...first]);
    expect(completionUndo(release, gesture.sent)).toEqual([...release, ...second, ...first]);
    expect(undoOfSent([])).toBeNull();
    expect(completionUndo(null, [])).toBeNull();
  });

  it("a completed gesture is one entry of what it touched; none when it touched nothing", () => {
    const gesture = startGesture(start, drag, null);
    const moved: EditorState = { ...start, layout: { ...start.layout, "/a": { x: 50, y: 50 } }, selection: selectNode("/a") };
    expect(gestureEntry(gesture.before, moved, null)).toEqual({
      graph: null,
      layout: { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 50, y: 50 } } },
    });
    expect(gestureEntry(gesture.before, { ...start, selection: selectNode("/a") }, null)).toBeNull();
  });

  it("a rename made by the gesture itself, then cancel: `before` lands under the original paths", () => {
    const gesture0 = startGesture(start, drag, null);
    // The gesture sends a rename of /a, then moves the node under its new path.
    const renamed = run(graph, [{ type: "node/rename", path: "/a", name: "renamed" }]);
    const gesture = steppedGesture(gesture0, drag, renamed.inverse);
    const followed = followEvents(start, renamed.events, renamed.graph, types);
    const during: EditorState = { ...followed, layout: { ...followed.layout, "/renamed": { x: 70, y: 70 } } };
    expect(gesture.before.layout).toBe(start.layout);

    // Cancel: the graph goes back first, then `before` is put back.
    const undo = undoOfSent(gesture.sent);
    expect(undo).not.toBeNull();
    const back = run(renamed.graph, undo ?? []);
    const cancelled = cancelledState(followEvents(during, back.events, back.graph, types), gesture.before);
    expect(back.graph).toEqual(graph);
    expect(cancelled.layout).toEqual({ "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 100 } });
    expect(cancelled.layout["/renamed"]).toBeUndefined();
    expect(cancelled.selection).toEqual(selectNode("/b"));
  });
});

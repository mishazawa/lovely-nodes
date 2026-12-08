import { describe, expect, it } from "vitest";
import type { BoxesAndNotes, NetworkBox } from "./boxes-notes.js";
import { diffEditorStates } from "./editor-diff.js";
import { initialEditorState } from "./editor-state.js";
import { EMPTY_HISTORY, boxesChange, pushEntry } from "./history.js";
import { entryOfStep, followHistoryRenames, putBackBoxes, putBackPositions } from "./history-entry.js";
import { selectNode } from "./selection.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/a": node("source"), "/b": node("source"), "/net": subnet(), "/net/c": node("source") });
const box: NetworkBox = { rect: { x: 0, y: 0, width: 100, height: 100 }, title: "box", colour: "#5b6573", collapsed: false };
const boxed: BoxesAndNotes = { "/": { boxes: { box1: box }, notes: {}, members: { "/a": "box1" } } };

describe("entryOfStep", () => {
  const start = initialEditorState(graph, { layout: { "/a": { x: 0, y: 0 }, "/b": { x: 9, y: 9 } }, boxes: boxed, navigation: { network: "/", views: {} } });

  it("holds only the positions and items the step touched", () => {
    const after = {
      ...start,
      layout: { ...start.layout, "/a": { x: 5, y: 5 } },
      boxes: { "/": { boxes: { box1: box }, notes: {}, members: {} } },
    };
    const entry = entryOfStep(start, after, diffEditorStates(start, after), null);
    expect(entry).toEqual({
      graph: null,
      layout: { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 5, y: 5 } } },
      boxes: {
        before: { "/": { boxes: {}, notes: {}, members: { "/a": "box1" } } },
        after: { "/": { boxes: {}, notes: {}, members: { "/a": null } } },
      },
    });
  });

  it("is null for a change of navigation or selection only, and graph-only with an inverse", () => {
    const selected = { ...start, selection: selectNode("/a"), navigation: { network: "/net", views: {} } };
    expect(entryOfStep(start, selected, diffEditorStates(start, selected), null)).toBeNull();
    const inverse = [{ type: "node/delete", path: "/x" } as const];
    expect(entryOfStep(start, start, diffEditorStates(start, start), inverse)).toEqual({ graph: inverse, layout: null });
  });
});

describe("putBackPositions", () => {
  it("puts back positions of nodes that exist and leaves no key for a node that does not", () => {
    const layout = { "/a": { x: 1, y: 1 } };
    const next = putBackPositions(layout, { "/a": { x: 0, y: 0 }, "/gone": { x: 3, y: 3 } }, graph);
    expect(next).toEqual({ "/a": { x: 0, y: 0 } });
    expect(putBackPositions(layout, { "/a": { x: 1, y: 1 } }, graph)).toBe(layout);
  });
});

describe("putBackBoxes", () => {
  it("adds, replaces and removes items; memberships only for nodes that exist; networks only that exist", () => {
    const patch = {
      "/": { boxes: { box1: null, box2: box }, notes: {}, members: { "/a": null, "/b": "box2", "/gone": "box2" } },
      "/missing": { boxes: { box9: box }, notes: {}, members: {} },
    };
    expect(putBackBoxes(boxed, patch, graph)).toEqual({ "/": { boxes: { box2: box }, notes: {}, members: { "/b": "box2" } } });
  });

  it("returns the boxes themselves when nothing changes", () => {
    expect(putBackBoxes(boxed, { "/": { boxes: { box1: box }, notes: {}, members: { "/a": "box1" } } }, graph)).toBe(boxed);
  });

  it("drops a network left empty", () => {
    expect(putBackBoxes(boxed, { "/": { boxes: { box1: null }, notes: {}, members: { "/a": null } } }, graph)).toEqual({});
  });
});

describe("followHistoryRenames", () => {
  it("moves the paths of every entry, on both stacks, by the renames of a foreign change", () => {
    const change = boxesChange(boxed, { "/net": { boxes: {}, notes: {}, members: {} }, "/": { boxes: {}, notes: {}, members: {} } });
    const entry = { graph: null, layout: { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 5, y: 5 } } }, boxes: change };
    const history = { ...pushEntry(EMPTY_HISTORY, entry), redo: [entry] };
    const followed = followHistoryRenames(history, [{ type: "node:renamed", renames: [{ from: "/a", to: "/z" }] }]);
    for (const moved of [followed.undo[0], followed.redo[0]]) {
      expect(moved?.layout).toEqual({ before: { "/z": { x: 0, y: 0 } }, after: { "/z": { x: 5, y: 5 } } });
      expect(moved?.boxes?.before["/"]?.members).toEqual({ "/z": "box1" });
    }
    expect(followHistoryRenames(history, [{ type: "node:deleted", path: "/a" }])).toBe(history);
  });

  it("moves a renamed subnet's network key", () => {
    const entry = { graph: null, layout: null, boxes: { before: { "/net": { boxes: { box1: null }, notes: {}, members: {} } }, after: { "/net": { boxes: { box1: box }, notes: {}, members: {} } } } };
    const followed = followHistoryRenames(pushEntry(EMPTY_HISTORY, entry), [
      { type: "node:renamed", renames: [{ from: "/net", to: "/grp" }, { from: "/net/c", to: "/grp/c" }] },
    ]);
    expect(Object.keys(followed.undo[0]?.boxes?.after ?? {})).toEqual(["/grp"]);
  });
});

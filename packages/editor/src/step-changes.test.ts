import { describe, expect, it } from "vitest";
import { initialEditorState } from "./editor-state.js";
import { selectNode } from "./selection.js";
import { withStepChanges } from "./step-changes.js";
import { graphOf, node } from "./test/fixtures.js";

const graph = graphOf({ "/a": node("source"), "/b": node("source") });
const before = initialEditorState(graph, { layout: { "/a": { x: 0, y: 0 }, "/b": { x: 100, y: 0 } }, boxes: {}, navigation: { network: "/", views: {} } });

describe("withStepChanges", () => {
  it("returns the followed state itself when the step changed nothing", () => {
    const followed = { ...before };
    expect(withStepChanges(before, before, followed, graph)).toBe(followed);
  });

  it("lays a planned position over the one a rename carried along, and keeps what follow did elsewhere", () => {
    // As an extract: the step plans /c where /net/c's position was carried by the rename.
    const renamed = graphOf({ "/a": node("source"), "/c": node("source") });
    const stepped = { ...before, layout: { ...before.layout, "/c": { x: 7, y: 7 } } };
    const followed = { ...before, layout: { "/a": { x: 0, y: 0 }, "/c": { x: 50, y: 50 } } };
    const next = withStepChanges(before, stepped, followed, renamed);
    expect(next.layout).toEqual({ "/a": { x: 0, y: 0 }, "/c": { x: 7, y: 7 } });
  });

  it("takes the selection, selected item, navigation and overlay the step set, and follow's otherwise", () => {
    const stepped = { ...before, selection: selectNode("/b") };
    const followed = { ...before, overlay: null, selectedItem: { type: "note" as const, id: "note1" } };
    const next = withStepChanges(before, stepped, followed, graph);
    expect(next.selection).toBe(stepped.selection);
    expect(next.selectedItem).toBe(followed.selectedItem);
  });

  it("replaces the boxes of the networks the step changed", () => {
    const items = { boxes: {}, notes: {}, members: { "/a": "box1" } };
    const stepped = { ...before, boxes: { "/": items } };
    const followed = { ...before, boxes: { "/net": { boxes: {}, notes: {}, members: {} } } };
    expect(withStepChanges(before, stepped, followed, graph).boxes).toEqual({ "/": items, "/net": { boxes: {}, notes: {}, members: {} } });
  });

  it("auto-lays out a node with no position", () => {
    const grown = graphOf({ "/a": node("source"), "/b": node("source"), "/new": node("source") });
    expect(withStepChanges(before, before, before, grown).layout["/new"]).toBeDefined();
  });
});

import { describe, expect, it } from "vitest";
import { LAYOUT_LAYER_HEIGHT } from "./auto-layout.js";
import { collapseSelection } from "./collapse-selection.js";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { historyNote } from "./history-note.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode, selectNodes } from "./selection.js";
import { editorHarness } from "./test/editor-harness.js";
import { graphOf, node, subnet, subnetTypes, wire } from "./test/fixtures.js";

// src → a → b → out; collapsing a and b gives one input (from src) and one output (to out).
const graph = graphOf(
  { "/src": node("source"), "/a": node("filter"), "/b": node("filter"), "/out": node("filter", { display: true }) },
  [wire("/src", "/a"), wire("/a", "/b"), wire("/b", "/out")],
);
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/a": { x: 0, y: 100 },
  "/b": { x: 200, y: 200 },
  "/out": { x: 0, y: 300 },
};

describe("collapseSelection", () => {
  it("puts the subnet at the selection's centre and selects it", () => {
    const edit = collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout });
    if (!edit.ok) throw new Error(edit.error.type);
    // The selection's boxes span x 0..350, y 100..230: centre (175, 165).
    expect(edit.layout.after["/subnet1"]).toEqual({ x: 175 - NODE_WIDTH / 2, y: 165 - NODE_HEIGHT / 2 });
    expect(edit.layout.before).toEqual({});
    expect(edit.selection).toEqual(selectNode("/subnet1"));
  });

  it("places the subnet inputs in a row above the moved nodes and the outputs below", () => {
    const edit = collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout });
    if (!edit.ok) throw new Error(edit.error.type);
    expect(edit.layout.after["/subnet1/subnet_input1"]).toEqual({ x: 175 - NODE_WIDTH / 2, y: 100 - LAYOUT_LAYER_HEIGHT });
    expect(edit.layout.after["/subnet1/subnet_output1"]).toEqual({
      x: 175 - NODE_WIDTH / 2,
      y: 230 + LAYOUT_LAYER_HEIGHT - NODE_HEIGHT,
    });
  });

  it("numbers outer sources left to right by their x in the layout", () => {
    // Two sources feed an overlay; the one named later sits further left.
    const sources = graphOf(
      { "/z": node("source"), "/y": node("source"), "/mix": node("overlay") },
      [wire("/z", "/mix", 0), wire("/y", "/mix", 1)],
    );
    const placed: Layout = { "/z": { x: 0, y: 0 }, "/y": { x: -300, y: 0 }, "/mix": { x: 0, y: 100 } };
    const edit = collapseSelection({ graph: sources, types: subnetTypes, selection: selectNode("/mix"), layout: placed });
    if (!edit.ok) throw new Error(edit.error.type);
    expect(edit.commands).toContainEqual({ type: "wire/connect", from: { node: "/y", output: 0 }, to: { node: "/subnet1", input: 0 } });
    expect(edit.commands).toContainEqual({ type: "wire/connect", from: { node: "/z", output: 0 }, to: { node: "/subnet1", input: 1 } });
  });

  it("passes the planner's refusal on", () => {
    expect(collapseSelection({ graph, types: subnetTypes, selection: EMPTY_SELECTION, layout })).toEqual({
      ok: false,
      error: { type: "empty-selection" },
    });
  });

  it("keeps the moved nodes' layout inside, and Cmd+Z restores graph and layout as one step", () => {
    const editor = editorHarness(graph, subnetTypes, layout);
    editor.apply(collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout }));
    expect(editor.store.getGraph().nodes["/subnet1/a"]).toBeDefined();
    expect(editor.layout()["/subnet1/a"]).toEqual(layout["/a"]);
    expect(editor.layout()["/subnet1/b"]).toEqual(layout["/b"]);

    expect(editor.history.undo()).toBe(true);
    expect(editor.store.getGraph()).toEqual(graph);
    for (const path of Object.keys(layout)) expect(editor.layout()[path]).toEqual(layout[path]);
    expect(editor.history.canUndo()).toBe(false);

    expect(editor.history.redo()).toBe(true);
    expect(editor.store.getGraph().nodes["/subnet1"]).toBeDefined();
    expect(editor.layout()["/subnet1"]).toEqual({ x: 175 - NODE_WIDTH / 2, y: 165 - NODE_HEIGHT / 2 });
    expect(editor.layout()["/subnet1/a"]).toEqual(layout["/a"]);
  });

  it("an undo of the collapse while inside the subnet goes up to the network it was made in", () => {
    const editor = editorHarness(graph, subnetTypes, layout);
    editor.apply(collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout }));
    editor.enter("/subnet1");
    expect(editor.history.undo()).toBe(true);
    expect(editor.network()).toBe("/");
  });

  it("an undo of the collapse seen from another network is noted by name", () => {
    const withOther = graphOf({ ...graph.nodes, "/other": subnet(), "/other/x": node("source", { display: true }) }, [...graph.wires]);
    const editor = editorHarness(withOther, subnetTypes, layout);
    editor.apply(collapseSelection({ graph: withOther, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout }));
    editor.enter("/other");
    expect(editor.history.undo()).toBe(true);
    expect(editor.network()).toBe("/other");
    const undone = editor.changes.at(-1);
    if (undone === undefined) throw new Error("no change");
    expect(historyNote(undone, editor.network())).toBe("Undo: collapse into subnet1 in /");
  });

  it("collapsing nodes out of a network box takes them out of it; undo puts them back", () => {
    const box = { rect: { x: -20, y: 80, width: 400, height: 200 }, title: "grade", colour: "#5b6573", collapsed: false };
    const boxes = { "/": { boxes: { box1: box }, notes: {}, members: { "/a": "box1", "/b": "box1", "/out": "box1" } } };
    const editor = editorHarness(graph, subnetTypes, layout, "/", boxes);
    editor.apply(collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout }));
    expect(editor.boxes()["/"]?.members).toEqual({ "/out": "box1" });
    expect(editor.boxes()["/"]?.boxes["box1"]).toEqual(box);
    expect(editor.history.undo()).toBe(true);
    expect(editor.boxes()).toEqual(boxes);
    expect(editor.history.redo()).toBe(true);
    expect(editor.boxes()["/"]?.members).toEqual({ "/out": "box1" });
  });

  it("an undo of something else while inside the subnet stays there", () => {
    const editor = editorHarness(graph, subnetTypes, layout);
    editor.apply(collapseSelection({ graph, types: subnetTypes, selection: selectNodes(["/a", "/b"]), layout }));
    editor.enter("/subnet1");
    editor.history.dispatch([{ type: "node/delete", path: "/out" }]);
    expect(editor.history.undo()).toBe(true);
    expect(editor.network()).toBe("/subnet1");
  });
});

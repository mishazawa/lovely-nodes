import { describe, expect, it } from "vitest";
import { extractContents } from "./extract-contents.js";
import { historyNote } from "./history-note.js";
import type { Layout } from "./layout.js";
import { selectNodes } from "./selection.js";
import { editorHarness } from "./test/editor-harness.js";
import { graphOf, node, subnet, subnetInput, subnetOutput, subnetTypes, wire } from "./test/fixtures.js";

// src → net (in1 → a → b → out1) → tail
const graph = graphOf(
  {
    "/src": node("source"),
    "/net": subnet(),
    "/net/in1": subnetInput(1),
    "/net/a": node("filter"),
    "/net/b": node("filter", { display: true }),
    "/net/out1": subnetOutput(1),
    "/tail": node("filter", { display: true }),
  },
  [wire("/src", "/net"), wire("/net/in1", "/net/a"), wire("/net/a", "/net/b"), wire("/net/b", "/net/out1"), wire("/net", "/tail")],
);
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/net": { x: 500, y: 500 },
  "/tail": { x: 0, y: 900 },
  "/net/in1": { x: 0, y: -80 },
  "/net/a": { x: 0, y: 0 },
  "/net/b": { x: 100, y: 200 },
  "/net/out1": { x: 0, y: 300 },
};

describe("extractContents", () => {
  it("places the children where the subnet was, keeping their relative layout, and selects them", () => {
    const edit = extractContents({ graph, types: subnetTypes, path: "/net", layout });
    if (!edit.ok) throw new Error(edit.error.type);
    // a and b span x 0..250, y 0..230; their centred box moves onto the subnet's box at (500, 500).
    const dx = 500 - (125 - 75);
    const dy = 500 - (115 - 15);
    expect(edit.layout.after).toEqual({ "/a": { x: dx, y: dy }, "/b": { x: 100 + dx, y: 200 + dy } });
    expect(edit.layout.before).toEqual({ "/net/a": { x: 0, y: 0 }, "/net/b": { x: 100, y: 200 } });
    expect(edit.selection).toEqual(selectNodes(["/a", "/b"]));
  });

  it("lays out children that never had a position first", () => {
    const edit = extractContents({ graph, types: subnetTypes, path: "/net", layout: { "/net": { x: 10, y: 10 } } });
    if (!edit.ok) throw new Error(edit.error.type);
    expect(Object.keys(edit.layout.after).sort()).toEqual(["/a", "/b"]);
  });

  it("refuses a node that is not a subnet", () => {
    expect(extractContents({ graph, types: subnetTypes, path: "/src", layout })).toEqual({
      ok: false,
      error: { type: "not-a-subnet", path: "/src" },
    });
  });

  it("is one history entry; undo puts the children back inside where they were", () => {
    const editor = editorHarness(graph, subnetTypes, layout);
    const edit = extractContents({ graph, types: subnetTypes, path: "/net", layout });
    editor.apply(edit);
    if (!edit.ok) throw new Error(edit.error.type);
    expect(editor.store.getGraph().nodes["/net"]).toBeUndefined();
    expect(editor.store.getGraph().wires).toContainEqual(wire("/src", "/a"));
    expect(editor.layout()["/a"]).toEqual(edit.layout.after["/a"]);
    expect(editor.layout()["/b"]).toEqual(edit.layout.after["/b"]);

    expect(editor.history.undo()).toBe(true);
    expect(editor.store.getGraph()).toEqual(graph);
    expect(editor.layout()["/net/a"]).toEqual(layout["/net/a"]);
    expect(editor.layout()["/net/b"]).toEqual(layout["/net/b"]);

    expect(editor.history.redo()).toBe(true);
    expect(editor.layout()["/a"]).toEqual(edit.layout.after["/a"]);
  });

  it("an undo and redo seen from another network are noted as the extract", () => {
    const withOther = graphOf({ ...graph.nodes, "/other": subnet(), "/other/x": node("source", { display: true }) }, [...graph.wires]);
    const editor = editorHarness(withOther, subnetTypes, layout);
    editor.apply(extractContents({ graph: withOther, types: subnetTypes, path: "/net", layout }));
    editor.enter("/other");
    expect(editor.history.undo()).toBe(true);
    const undone = editor.changes.at(-1);
    if (undone === undefined) throw new Error("no change");
    expect(historyNote(undone, editor.network())).toBe("Undo: extract net in /");
    expect(editor.history.redo()).toBe(true);
    const redone = editor.changes.at(-1);
    if (redone === undefined) throw new Error("no change");
    expect(historyNote(redone, editor.network())).toBe("Redo: extract net in /");
  });
});

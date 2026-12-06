import { describe, expect, it } from "vitest";
import {
  boxAroundNodes,
  createNote,
  deleteItem,
  dropNodes,
  dropNote,
  moveItem,
  nextColour,
  resizeItem,
  setItemColour,
  setItemText,
  toggleCollapsed,
} from "./box-note-edits.js";
import {
  BOX_COLOURS,
  BOX_PADDING,
  BOX_TITLE_HEIGHT,
  EMPTY_BOXES_AND_NOTES,
  MIN_ITEM_SIZE,
  NOTE_COLOURS,
  itemsIn,
  type BoxesAndNotes,
} from "./boxes-notes.js";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import type { Layout } from "./layout.js";

const layout: Layout = {
  "/a": { x: 0, y: 0 },
  "/b": { x: 0, y: 100 },
  "/c": { x: 500, y: 0 },
};

/** A box around /a and /b, as Shift+O makes it. */
function boxedAB(): BoxesAndNotes {
  return boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/a", "/b"], layout, { x: 0, y: 0 }).data;
}

describe("boxAroundNodes", () => {
  it("fits a new box around the nodes with padding and a title bar, and makes them members", () => {
    const { data, id } = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/a", "/b"], layout, { x: 0, y: 0 });
    expect(id).toBe("box1");
    const items = itemsIn(data, "/");
    expect(items.boxes["box1"]).toEqual({
      rect: {
        x: -BOX_PADDING,
        y: -BOX_PADDING - BOX_TITLE_HEIGHT,
        width: NODE_WIDTH + 2 * BOX_PADDING,
        height: 100 + NODE_HEIGHT + 2 * BOX_PADDING + BOX_TITLE_HEIGHT,
      },
      title: "",
      colour: BOX_COLOURS[0],
      collapsed: false,
    });
    expect(items.members).toEqual({ "/a": "box1", "/b": "box1" });
  });

  it("makes an empty box at the pointer when no node is given", () => {
    const { data } = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", [], layout, { x: 40, y: 60 });
    expect(itemsIn(data, "/").boxes["box1"]?.rect).toMatchObject({ x: 40, y: 60 });
    expect(itemsIn(data, "/").members).toEqual({});
  });

  it("takes nodes out of the box they were in (one box per node) and numbers the next box", () => {
    const { data, id } = boxAroundNodes(boxedAB(), "/", ["/b"], layout, { x: 0, y: 0 });
    expect(id).toBe("box2");
    expect(itemsIn(data, "/").members).toEqual({ "/a": "box1", "/b": "box2" });
  });

  it("keeps each network's boxes apart", () => {
    const sub = boxAroundNodes(boxedAB(), "/sub", ["/sub/x"], { "/sub/x": { x: 0, y: 0 } }, { x: 0, y: 0 });
    expect(sub.id).toBe("box1");
    expect(Object.keys(sub.data)).toEqual(["/", "/sub"]);
  });
});

describe("dropNodes: join and leave", () => {
  it("joins a node dropped inside a box and grows the box to hold it", () => {
    const data = boxedAB();
    const before = itemsIn(data, "/").boxes["box1"]?.rect;
    // /c dropped with its centre just inside the right edge.
    const moved = { ...layout, "/c": { x: 80, y: 50 } };
    const next = dropNodes(data, "/", ["/c"], moved);
    const items = itemsIn(next, "/");
    expect(items.members["/c"]).toBe("box1");
    const rect = items.boxes["box1"]?.rect;
    expect(rect?.x).toBe(before?.x);
    expect(rect?.width).toBe(80 + NODE_WIDTH + BOX_PADDING - (before?.x ?? 0));
  });

  it("removes a node dragged out of its box; the box keeps its size", () => {
    const data = boxedAB();
    const next = dropNodes(data, "/", ["/b"], { ...layout, "/b": { x: 600, y: 600 } });
    expect(itemsIn(next, "/").members).toEqual({ "/a": "box1" });
    expect(itemsIn(next, "/").boxes["box1"]).toBe(itemsIn(data, "/").boxes["box1"]);
  });

  it("moves a node dropped in another box over to it", () => {
    let data = boxedAB();
    data = boxAroundNodes(data, "/", ["/c"], layout, { x: 0, y: 0 }).data;
    const next = dropNodes(data, "/", ["/a"], { ...layout, "/a": { x: 510, y: 10 } });
    expect(itemsIn(next, "/").members["/a"]).toBe("box2");
  });

  it("returns the same data when nothing joins, leaves or grows", () => {
    const data = boxedAB();
    expect(dropNodes(data, "/", ["/a"], layout)).toBe(data);
    expect(dropNodes(data, "/", ["/c"], layout)).toBe(data);
  });

  it("leaves members of a collapsed box alone and never joins one", () => {
    const data = toggleCollapsed(boxedAB(), "/", { type: "box", id: "box1" });
    expect(dropNodes(data, "/", ["/a"], { ...layout, "/a": { x: 900, y: 900 } })).toBe(data);
    // The collapsed bar's frame no longer takes nodes in.
    expect(dropNodes(data, "/", ["/c"], { ...layout, "/c": { x: 0, y: 50 } })).toBe(data);
  });
});

describe("moveItem", () => {
  it("moves a box with its nodes and notes", () => {
    let data = boxedAB();
    data = createNote(data, "/", { x: -10, y: 40 }).data;
    expect(itemsIn(data, "/").notes["note1"]?.box).toBe("box1");
    const box = itemsIn(data, "/").boxes["box1"];
    const result = moveItem(data, layout, "/", { type: "box", id: "box1" }, 30, -5);
    expect(result.layout).toEqual({ "/a": { x: 30, y: -5 }, "/b": { x: 30, y: 95 }, "/c": { x: 500, y: 0 } });
    expect(itemsIn(result.data, "/").boxes["box1"]?.rect).toMatchObject({ x: (box?.rect.x ?? 0) + 30, y: (box?.rect.y ?? 0) - 5 });
    expect(itemsIn(result.data, "/").notes["note1"]?.rect).toMatchObject({ x: 20, y: 35 });
  });

  it("moves a note on its own", () => {
    const data = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 0, y: 0 }).data;
    const result = moveItem(data, layout, "/", { type: "note", id: "note1" }, 5, 7);
    expect(result.layout).toBe(layout);
    expect(itemsIn(result.data, "/").notes["note1"]?.rect).toMatchObject({ x: 5, y: 7 });
  });
});

describe("collapse, edit, colour, resize, delete", () => {
  it("collapses and expands a box", () => {
    const collapsed = toggleCollapsed(boxedAB(), "/", { type: "box", id: "box1" });
    expect(itemsIn(collapsed, "/").boxes["box1"]?.collapsed).toBe(true);
    const expanded = toggleCollapsed(collapsed, "/", { type: "box", id: "box1" });
    expect(itemsIn(expanded, "/").boxes["box1"]?.collapsed).toBe(false);
  });

  it("sets a box title and a note's text; the same text changes nothing", () => {
    let data = createNote(boxedAB(), "/", { x: 800, y: 800 }).data;
    data = setItemText(data, "/", { type: "box", id: "box1" }, "inputs");
    data = setItemText(data, "/", { type: "note", id: "note1" }, "first\nsecond");
    expect(itemsIn(data, "/").boxes["box1"]?.title).toBe("inputs");
    expect(itemsIn(data, "/").notes["note1"]?.text).toBe("first\nsecond");
    expect(setItemText(data, "/", { type: "box", id: "box1" }, "inputs")).toBe(data);
  });

  it("cycles a colour through the palette", () => {
    const data = boxedAB();
    const box = { type: "box", id: "box1" } as const;
    expect(nextColour(data, "/", box)).toBe(BOX_COLOURS[1]);
    const recoloured = setItemColour(data, "/", box, nextColour(data, "/", box));
    expect(itemsIn(recoloured, "/").boxes["box1"]?.colour).toBe(BOX_COLOURS[1]);
    const noted = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 0, y: 0 }).data;
    expect(nextColour(noted, "/", { type: "note", id: "note1" })).toBe(NOTE_COLOURS[1]);
  });

  it("resizes from the bottom-right corner, never below the minimum", () => {
    const data = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 0, y: 0 }).data;
    const grown = resizeItem(data, "/", { type: "note", id: "note1" }, 50, 20);
    expect(itemsIn(grown, "/").notes["note1"]?.rect).toEqual({ x: 0, y: 0, width: 250, height: 120 });
    const shrunk = resizeItem(data, "/", { type: "note", id: "note1" }, -1000, -1000);
    expect(itemsIn(shrunk, "/").notes["note1"]?.rect).toMatchObject({ width: MIN_ITEM_SIZE.width, height: MIN_ITEM_SIZE.height });
  });

  it("deletes a box but keeps its nodes (no longer members) and its notes (boxless)", () => {
    const data = createNote(boxedAB(), "/", { x: -10, y: 40 }).data;
    const next = deleteItem(data, "/", { type: "box", id: "box1" });
    const items = itemsIn(next, "/");
    expect(items.boxes).toEqual({});
    expect(items.members).toEqual({});
    expect(items.notes["note1"]?.box).toBeNull();
  });

  it("deletes a note; a network left empty is dropped", () => {
    const data = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 0, y: 0 }).data;
    expect(deleteItem(data, "/", { type: "note", id: "note1" })).toEqual({});
  });
});

describe("notes in boxes", () => {
  it("a note created or dropped inside a box belongs to it; dragged out, it leaves", () => {
    let data = createNote(boxedAB(), "/", { x: 900, y: 900 }).data;
    expect(itemsIn(data, "/").notes["note1"]?.box).toBeNull();
    data = moveItem(data, layout, "/", { type: "note", id: "note1" }, -900, -900).data;
    data = dropNote(data, "/", "note1");
    expect(itemsIn(data, "/").notes["note1"]?.box).toBe("box1");
    data = moveItem(data, layout, "/", { type: "note", id: "note1" }, 900, 0).data;
    data = dropNote(data, "/", "note1");
    expect(itemsIn(data, "/").notes["note1"]?.box).toBeNull();
  });
});

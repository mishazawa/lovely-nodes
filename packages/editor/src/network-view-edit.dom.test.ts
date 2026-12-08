import type { Graph } from "@lovely-nodes/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { BoxesAndNotes } from "./boxes-notes.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { MOD, centreOf, mountTestView, unmountTestViews } from "./test/network-view-dom.js";

/**
 * The network view's in-place editors, stroke gestures and clipboard under
 * real input; the rest of the view is in `network-view.dom.test.ts`.
 */

beforeAll(async () => {
  await page.viewport(1000, 700);
});

afterEach(unmountTestViews);

/** A source wired into the filter under it, and a second filter to the right holding display. */
function sceneGraph(): Graph {
  return graphOf(
    {
      "/src": node("source"),
      "/flt": node("filter"),
      "/far": node("filter", { display: true }),
    },
    [wire("/src", "/flt")],
  );
}

const sceneLayout: Layout = {
  "/src": { x: 100, y: 100 },
  "/flt": { x: 100, y: 220 },
  "/far": { x: 350, y: 100 },
};

/** A network box and a sticky note to the right of the nodes. */
const sceneBoxes: BoxesAndNotes = {
  "/": {
    boxes: { box1: { rect: { x: 580, y: 40, width: 200, height: 140 }, title: "Old title", colour: "#3a4a5a", collapsed: false } },
    notes: { note1: { rect: { x: 580, y: 300, width: 200, height: 120 }, text: "old text", colour: "#5a5a3a", collapsed: false, box: null } },
    members: {},
  },
};

/** Empty space of the network, away from the nodes, the box and the note. */
const EMPTY: Point = { x: 300, y: 400 };

function mount() {
  const view = mountTestView(sceneGraph(), sceneLayout, sceneBoxes);
  return {
    ...view,
    editor: () => view.element.querySelector<HTMLInputElement | HTMLTextAreaElement>(".ln-item-editor"),
    box: () => view.state().boxes["/"]?.boxes["box1"],
    note: () => view.state().boxes["/"]?.notes["note1"],
    wires: () => view.store.getGraph().wires,
    /**
     * A double-click sent as one action: the editor it opens covers the spot,
     * so the pointer could not be brought back there for a separate release.
     */
    async doubleClick(point: Point): Promise<void> {
      await userEvent.dblClick(view.canvas, { position: view.onCanvas(point) });
    },
    /** Opens the node menu on `path` and picks the item labelled `label`. */
    async pickFromNodeMenu(path: string, label: string): Promise<void> {
      await view.rightClick(view.body(path));
      const items = Array.from(view.element.querySelectorAll<HTMLElement>(".ln-context-item"));
      const item = items.find((candidate) => candidate.querySelector(".ln-context-label")?.textContent === label);
      if (item === undefined) throw new Error(`no menu item ${label}`);
      await userEvent.click(item);
    },
    /** Where an editor's corner is, in the canvas's pixels. */
    cornerOnCanvas(editor: HTMLElement): Point {
      const canvasRect = view.canvas.getBoundingClientRect();
      const rect = editor.getBoundingClientRect();
      return { x: rect.left - canvasRect.left, y: rect.top - canvasRect.top };
    },
  };
}

describe("network view: renaming a node in place", () => {
  it("opens beside the node with the name selected, and Enter renames in one undo entry", async () => {
    const view = mount();
    await view.pickFromNodeMenu("/flt", "Rename…");
    const editor = view.editor();
    if (editor === null) throw new Error("no name editor");
    expect(view.state().overlay).toEqual({ type: "text-editor", target: { type: "node-name", path: "/flt" } });
    expect(editor.tagName).toBe("INPUT");
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe("flt");
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([0, 3]);
    // Just right of the node's box, level with it.
    const box = view.sceneNode("/flt").box;
    const corner = view.cornerOnCanvas(editor);
    expect(corner.x).toBeCloseTo(box.x + box.width + 6, 0);
    expect(corner.y).toBeCloseTo(box.y, 0);

    await userEvent.keyboard("blur{Enter}");
    expect(view.editor()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
    expect(view.store.getGraph().nodes["/blur"]).toBeDefined();
    expect(view.store.getGraph().nodes["/flt"]).toBeUndefined();
    expect(view.wires()).toEqual([wire("/src", "/blur")]);
    expect(view.position("/blur")).toEqual({ x: 100, y: 220 });
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("opens on a double-click on the name and types spaces as underscores", async () => {
    const view = mount();
    const box = view.sceneNode("/flt").box;
    await view.doubleClick({ x: box.x + box.width + 20, y: box.y + box.height / 2 });
    expect(view.state().overlay).toEqual({ type: "text-editor", target: { type: "node-name", path: "/flt" } });
    await userEvent.keyboard("my blur 2");
    expect(view.editor()?.value).toBe("my_blur_2");
    await userEvent.keyboard("{Enter}");
    expect(view.store.getGraph().nodes["/my_blur_2"]).toBeDefined();
  });

  it("drops the edit on Esc and gives the focus back", async () => {
    const view = mount();
    await view.pickFromNodeMenu("/flt", "Rename…");
    await userEvent.keyboard("blur{Escape}");
    expect(view.editor()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("keeps the edit when the user presses elsewhere on the canvas", async () => {
    const view = mount();
    await view.pickFromNodeMenu("/flt", "Rename…");
    await userEvent.keyboard("blur");
    await view.click(EMPTY);
    expect(view.editor()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(view.store.getGraph().nodes["/blur"]).toBeDefined();
  });

  it("keeps its keys from the keymap", async () => {
    const view = mount();
    await view.click(view.body("/far"));
    await view.pickFromNodeMenu("/far", "Rename…");
    // U goes up, Delete and Backspace delete the selection, Tab opens the menu: none of them here.
    await userEvent.keyboard("u{Delete}{Backspace}x");
    expect(view.editor()?.value).toBe("x");
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.tabMenu()).toBeNull();
    await userEvent.keyboard("{Escape}");
  });

  it("shows why a name was refused and leaves the node as it was", async () => {
    const view = mount();
    await view.pickFromNodeMenu("/flt", "Rename…");
    await userEvent.keyboard("9lives{Enter}");
    expect(view.editor()).toBeNull();
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.messages).toHaveLength(1);
    expect(view.toast()?.hidden).toBe(false);
    expect(view.toast()?.classList.contains("ln-problem")).toBe(true);
    expect(view.editorStore.canUndo()).toBe(false);
  });
});

describe("network view: box titles and notes edited in place", () => {
  it("edits a box's title on a double-click of its title bar, over the title bar", async () => {
    const view = mount();
    const bar = view.editorStore.getScene().boxes[0]?.titleBar;
    if (bar === undefined) throw new Error("fixture");
    await view.doubleClick(centreOf(bar));
    const editor = view.editor();
    if (editor === null) throw new Error("no title editor");
    expect(view.state().overlay).toEqual({ type: "text-editor", target: { type: "box", id: "box1" } });
    expect(editor.tagName).toBe("INPUT");
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe("Old title");
    const corner = view.cornerOnCanvas(editor);
    expect(corner.x).toBeCloseTo(bar.x, 0);
    expect(corner.y).toBeCloseTo(bar.y, 0);
    expect(editor.getBoundingClientRect().width).toBeCloseTo(bar.width, 0);

    await userEvent.keyboard("New title{Enter}");
    expect(view.editor()).toBeNull();
    expect(view.box()?.title).toBe("New title");
    expect(document.activeElement).toBe(view.element);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.box()?.title).toBe("Old title");
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("does not move the box on the double-click that opens its title", async () => {
    const view = mount();
    const bar = view.editorStore.getScene().boxes[0]?.titleBar;
    if (bar === undefined) throw new Error("fixture");
    await view.doubleClick(centreOf(bar));
    expect(view.editorStore.getGesture()).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(view.box()).toEqual(sceneBoxes["/"]?.boxes["box1"]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("edits a note's text in a textarea: Enter is a line break, Mod+Enter keeps the edit", async () => {
    const view = mount();
    const rect = view.editorStore.getScene().notes[0]?.rect;
    if (rect === undefined) throw new Error("fixture");
    await view.doubleClick(centreOf(rect));
    const editor = view.editor();
    if (editor === null) throw new Error("no note editor");
    expect(view.state().overlay).toEqual({ type: "text-editor", target: { type: "note", id: "note1" } });
    expect(editor.tagName).toBe("TEXTAREA");
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe("old text");
    const corner = view.cornerOnCanvas(editor);
    expect(corner.x).toBeCloseTo(rect.x, 0);
    expect(corner.y).toBeCloseTo(rect.y, 0);

    await userEvent.keyboard("one{Enter}two");
    expect(view.editor()).toBe(editor);
    expect(editor.value).toBe("one\ntwo");
    await userEvent.keyboard(`{${MOD}>}{Enter}{/${MOD}}`);
    expect(view.editor()).toBeNull();
    expect(view.note()?.text).toBe("one\ntwo");
    expect(document.activeElement).toBe(view.element);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.note()?.text).toBe("old text");
  });

  it("drops a note's edit on Esc and keeps it on a press elsewhere", async () => {
    const view = mount();
    const rect = view.editorStore.getScene().notes[0]?.rect;
    if (rect === undefined) throw new Error("fixture");
    await view.doubleClick(centreOf(rect));
    await userEvent.keyboard("dropped{Escape}");
    expect(view.editor()).toBeNull();
    expect(view.note()?.text).toBe("old text");
    // The Esc closed the editor: the next two presses are a new double-click.
    await view.doubleClick(centreOf(rect));
    await userEvent.keyboard("kept");
    await view.click(EMPTY);
    expect(view.editor()).toBeNull();
    expect(view.note()?.text).toBe("kept");
  });

  it("makes a box on Shift+O and a note on Shift+P at the pointer, one undo entry each", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Shift>}o{/Shift}");
    const boxes = Object.entries(view.state().boxes["/"]?.boxes ?? {});
    expect(boxes).toHaveLength(2);
    await userEvent.keyboard("{Shift>}p{/Shift}");
    const notes = Object.entries(view.state().boxes["/"]?.notes ?? {});
    expect(notes).toHaveLength(2);
    const made = notes.find(([id]) => id !== "note1")?.[1];
    expect(made?.rect.x).toBeLessThanOrEqual(EMPTY.x);
    expect(made?.rect.y).toBeLessThanOrEqual(EMPTY.y);
    // Whatever making one opens (its text editor) is closed before the undos.
    if (view.state().overlay !== null) await userEvent.keyboard("{Escape}");
    expect(view.editorStore.undo()).toBe(true);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.state().boxes).toEqual(sceneBoxes);
    expect(view.editorStore.canUndo()).toBe(false);
  });
});

describe("network view: flag keys", () => {
  it("Q and Shift+W toggle bypass and template on the selected nodes; R and W act on one node only, one undo entry each", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    view.editorStore.dispatch({ type: "selection/set", nodes: ["/src", "/flt"] });
    await userEvent.keyboard("q");
    const flags = (path: string) => view.store.getGraph().nodes[path]?.flags;
    expect(flags("/src")?.bypass).toBe(true);
    expect(flags("/flt")?.bypass).toBe(true);
    // With two nodes selected R and W do nothing.
    await userEvent.keyboard("r");
    await userEvent.keyboard("w");
    expect(flags("/far")?.display).toBe(true);
    expect(flags("/flt")?.template).toBeUndefined();
    await userEvent.keyboard("{Shift>}w{/Shift}");
    expect(flags("/src")?.template).toBe(true);
    expect(flags("/flt")?.template).toBe(true);
    view.editorStore.dispatch({ type: "selection/set", nodes: ["/flt"] });
    await userEvent.keyboard("r");
    expect(flags("/flt")?.display).toBe(true);
    expect(flags("/far")?.display).toBeUndefined();
    await userEvent.keyboard("w");
    expect(flags("/flt")?.template).toBe(true);
    expect(flags("/src")?.template).toBeUndefined();
    for (let entry = 0; entry < 4; entry++) expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
  });
});

describe("network view: the knife", () => {
  /** A stroke across the wire from /src down to /flt. */
  const from: Point = { x: 60, y: 175 };
  const to: Point = { x: 300, y: 175 };

  it("cuts the wires a stroke crosses while Y is held, as one undo entry", async () => {
    const view = mount();
    await view.moveTo(from);
    await userEvent.keyboard("{y>}");
    await view.press(from);
    await view.moveTo({ x: 120, y: 175 });
    await view.moveTo(to);
    expect(view.editorStore.getScene().knife).not.toBeNull();
    expect(view.editorStore.getScene().wires.map((drawn) => drawn.cut)).toEqual([true]);
    expect(view.wires()).toHaveLength(1);
    await view.release();
    await userEvent.keyboard("{/y}");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.editorStore.getScene().knife).toBeNull();
    expect(view.wires()).toEqual([]);
    expect(view.selected()).toEqual([]);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.wires()).toEqual([wire("/src", "/flt")]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("starts on a node without selecting or moving it", async () => {
    const view = mount();
    const start = view.body("/far");
    await view.moveTo(start);
    await userEvent.keyboard("{y>}");
    await view.press(start);
    await view.moveTo({ x: start.x + 60, y: start.y + 60 });
    expect(view.editorStore.getScene().knife).not.toBeNull();
    await view.release();
    await userEvent.keyboard("{/y}");
    expect(view.selected()).toEqual([]);
    expect(view.position("/far")).toEqual({ x: 350, y: 100 });
    expect(view.wires()).toHaveLength(1);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("cuts nothing when the key comes up before the button", async () => {
    const view = mount();
    await view.moveTo(from);
    await userEvent.keyboard("{y>}");
    await view.press(from);
    await view.moveTo(to);
    await userEvent.keyboard("{/y}");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.editorStore.getScene().knife).toBeNull();
    await view.release();
    expect(view.wires()).toHaveLength(1);
    expect(view.editorStore.canUndo()).toBe(false);
    // With the key up, the next drag over empty space is a selection box again.
    await view.press(from);
    await view.moveTo(to);
    expect(view.editorStore.getScene().box).not.toBeNull();
    await view.release();
    expect(view.wires()).toHaveLength(1);
  });

  it("cuts nothing on Esc mid-stroke", async () => {
    const view = mount();
    await view.moveTo(from);
    await userEvent.keyboard("{y>}");
    await view.press(from);
    await view.moveTo(to);
    await userEvent.keyboard("{Escape}");
    expect(view.editorStore.getGesture()).toBeNull();
    await view.release();
    await userEvent.keyboard("{/y}");
    expect(view.wires()).toHaveLength(1);
    expect(view.editorStore.canUndo()).toBe(false);
  });
});

describe("network view: the wire stroke", () => {
  /** A stroke through /src and then /far, both in one row. */
  const from: Point = { x: 60, y: 115 };
  const to: Point = { x: 560, y: 115 };

  it("wires the nodes a stroke crosses, in the order crossed, while J is held", async () => {
    const view = mount();
    await view.moveTo(from);
    await userEvent.keyboard("{j>}");
    await view.press(from);
    await view.moveTo({ x: 300, y: 115 });
    await view.moveTo(to);
    const stroke = view.editorStore.getScene().wireStroke;
    expect(stroke).not.toBeNull();
    expect(view.wires()).toHaveLength(1);
    await view.release();
    await userEvent.keyboard("{/j}");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.editorStore.getScene().wireStroke).toBeNull();
    expect(view.wires()).toHaveLength(2);
    expect(view.wires()).toContainEqual(wire("/src", "/flt"));
    expect(view.wires()).toContainEqual(wire("/src", "/far"));
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("wires nothing when the key comes up before the button, or on Esc", async () => {
    const view = mount();
    await view.moveTo(from);
    await userEvent.keyboard("{j>}");
    await view.press(from);
    await view.moveTo(to);
    await userEvent.keyboard("{/j}");
    expect(view.editorStore.getGesture()).toBeNull();
    await view.release();
    expect(view.wires()).toHaveLength(1);

    await userEvent.keyboard("{j>}");
    await view.press(from);
    await view.moveTo(to);
    await userEvent.keyboard("{Escape}");
    expect(view.editorStore.getGesture()).toBeNull();
    await view.release();
    await userEvent.keyboard("{/j}");
    expect(view.wires()).toHaveLength(1);
    expect(view.editorStore.canUndo()).toBe(false);
  });
});

describe("network view: the clipboard", () => {
  function sources(graph: Graph): string[] {
    return Object.keys(graph.nodes).filter((path) => graph.nodes[path]?.type === "test::source::v1");
  }

  it("pastes a copied node under the pointer on Mod+V, as one undo entry", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    await userEvent.keyboard(`{${MOD}>}c{/${MOD}}`);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    await view.moveTo(EMPTY);
    await userEvent.keyboard(`{${MOD}>}v{/${MOD}}`);
    // Reading the clipboard is asynchronous.
    await expect.poll(() => sources(view.store.getGraph())).toHaveLength(2);
    const pasted = sources(view.store.getGraph()).find((path) => path !== "/src");
    if (pasted === undefined) throw new Error("nothing pasted");
    expect(view.selected()).toEqual([pasted]);
    const box = view.sceneNode(pasted).box;
    expect(Math.abs(centreOf(box).x - EMPTY.x)).toBeLessThanOrEqual(box.width);
    expect(Math.abs(centreOf(box).y - EMPTY.y)).toBeLessThanOrEqual(box.height * 2);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("cuts the selection on Mod+X and brings it back on Mod+V", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    await userEvent.keyboard(`{${MOD}>}x{/${MOD}}`);
    expect(sources(view.store.getGraph())).toEqual([]);
    expect(view.wires()).toEqual([]);
    await view.moveTo(EMPTY);
    await userEvent.keyboard(`{${MOD}>}v{/${MOD}}`);
    await expect.poll(() => sources(view.store.getGraph())).toHaveLength(1);
  });

  it("copies nothing and deletes nothing on Mod+X with no node selected", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard(`{${MOD}>}x{/${MOD}}`);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("copies and pastes through the node menu too", async () => {
    const view = mount();
    await view.pickFromNodeMenu("/far", "Copy");
    await view.moveTo(EMPTY);
    await userEvent.keyboard(`{${MOD}>}v{/${MOD}}`);
    await expect.poll(() => Object.keys(view.store.getGraph().nodes)).toHaveLength(4);
  });
});

describe("network view: layout", () => {
  it("L lays out the whole network with nothing selected, keeping its top-left corner, one undo entry", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("l");
    const layout = () => view.state().layout;
    // /far and /src side by side in the top row from the old corner (100, 100), /flt under /src.
    expect(layout()["/far"]).toEqual({ x: 100, y: 100 });
    expect(layout()["/src"]?.y).toBe(100);
    expect(layout()["/flt"]?.x).toBe(layout()["/src"]?.x);
    expect(layout()["/flt"]?.y).toBeGreaterThan(100);
    expect(view.editorStore.undo()).toBe(true);
    expect(layout()).toMatchObject(sceneLayout);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("Layout in the node menu lays out the selected nodes only", async () => {
    const view = mount();
    view.editorStore.dispatch({ type: "layout/move", positions: { "/flt": { x: 400, y: 500 } } });
    view.editorStore.dispatch({ type: "selection/set", nodes: ["/src", "/flt"] });
    await view.pickFromNodeMenu("/src", "Layout");
    expect(view.state().layout["/flt"]?.x).toBe(100);
    expect(view.state().layout["/flt"]?.y).toBeLessThan(500);
    expect(view.state().layout["/far"]).toEqual(sceneLayout["/far"]);
  });
});

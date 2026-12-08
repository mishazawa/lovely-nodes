import { createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { BoxesAndNotes, NetworkBox } from "./boxes-notes.js";
import type { EditorData } from "./editor-section.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import { copyFragment } from "./fragment.js";
import type { Intent } from "./intents.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

const box: NetworkBox = { rect: { x: -50, y: -50, width: 400, height: 300 }, title: "box", colour: "#5b6573", collapsed: false };
const boxed: BoxesAndNotes = { "/": { boxes: { box1: box }, notes: {}, members: { "/f": "box1" } } };

/** `/src` → `/f` (in box1), and `/net` holding `/net/a` → `/net/g`. */
function sample(): Graph {
  return graphOf(
    {
      "/src": node("source"),
      "/f": node("filter", { display: true }),
      "/net": subnet(),
      "/net/a": node("source"),
      "/net/g": node("filter", { display: true }),
    },
    [wire("/src", "/f"), wire("/net/a", "/net/g")],
  );
}

const layout = {
  "/src": { x: 0, y: 0 },
  "/f": { x: 0, y: 100 },
  "/net": { x: 300, y: 0 },
  "/net/a": { x: 0, y: 0 },
  "/net/g": { x: 0, y: 100 },
};

function setup(data: Partial<EditorData> = {}, graph: Graph = sample()) {
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({
    store,
    types,
    data: { layout, boxes: boxed, navigation: { network: "/", views: {} }, ...data },
  });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  const canUndo = (): boolean => editorStore.canUndo();
  const run = (intent: Intent) => editorStore.dispatch(intent);
  const select = (...paths: string[]) => editorStore.dispatch({ type: "selection/set", nodes: paths });
  return { store, editorStore, seen, canUndo, run, select, state: () => editorStore.getState(), graph: () => store.getGraph() };
}

describe("one-shot intents through the editor store", () => {
  describe("selection", () => {
    it("selection/all selects every node of the current network, no entry", () => {
      const t = setup();
      expect(t.run({ type: "selection/all" })).toEqual({ ok: true, message: null });
      expect(t.state().selection.nodes).toEqual(["/f", "/net", "/src"]);
      expect(t.canUndo()).toBe(false);
      expect(t.seen.at(-1)?.events).toEqual([{ type: "selection:changed" }]);
    });

    it("selection/set selects nodes of the current network; a missing or foreign path is refused with the state unchanged", () => {
      const t = setup();
      t.run({ type: "selection/set", nodes: ["/src", "/f"] });
      expect(t.state().selection).toEqual(selectNodes(["/src", "/f"]));
      const before = t.state();
      const result = t.run({ type: "selection/set", nodes: ["/net/a"] });
      expect(result.ok).toBe(false);
      expect(result.message).not.toBeNull();
      expect(t.state()).toBe(before);
      expect(t.seen.at(-1)).toMatchObject({ events: [], message: result.message });
      expect(t.run({ type: "selection/set", nodes: ["/missing"] }).ok).toBe(false);
      expect(t.canUndo()).toBe(false);
    });
  });

  describe("selection/delete", () => {
    it("deletes the selected nodes, dropping their box membership, as one entry; undo puts node, position and membership back", () => {
      const t = setup();
      const graphBefore = t.graph();
      t.select("/f");
      t.run({ type: "selection/delete" });
      expect(t.graph().nodes["/f"]).toBeUndefined();
      expect(t.state().boxes["/"]?.members).toEqual({});
      expect(t.state().selection.nodes).toEqual([]);
      expect(t.canUndo()).toBe(true);
      expect(t.editorStore.undo()).toBe(true);
      expect(t.canUndo()).toBe(false);
      expect(t.graph()).toEqual(graphBefore);
      expect(t.state().layout["/f"]).toEqual({ x: 0, y: 100 });
      expect(t.state().boxes).toEqual(boxed);
      expect(t.editorStore.redo()).toBe(true);
      expect(t.state().boxes["/"]?.members).toEqual({});
    });

    it("deletes the selected box (its nodes stay) as one entry; undo brings it back", () => {
      const t = setup();
      // A click on the box's title bar selects it.
      const title = { x: box.rect.x + 200, y: box.rect.y + 11 };
      const none = { shift: false, alt: false, cmd: false };
      t.run({ type: "pointer/down", point: title, modifiers: none });
      t.run({ type: "pointer/up", point: title, modifiers: none });
      expect(t.state().selectedItem).toEqual({ type: "box", id: "box1" });
      t.run({ type: "selection/delete" });
      expect(t.state().boxes).toEqual({});
      expect(t.state().selectedItem).toBeNull();
      expect(t.graph().nodes["/f"]).toBeDefined();
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.state().boxes).toEqual(boxed);
    });

    it("does nothing with nothing selected", () => {
      const t = setup();
      expect(t.run({ type: "selection/delete" })).toEqual({ ok: true, message: null });
      expect(t.seen).toHaveLength(0);
    });
  });

  it("selection/duplicate copies the selection beside itself and selects the copy, one entry", () => {
    const t = setup();
    t.select("/src");
    t.run({ type: "selection/duplicate" });
    expect(t.state().selection.nodes).toEqual(["/src1"]);
    expect(t.state().layout["/src1"]).toEqual({ x: 30, y: 30 });
    expect(t.canUndo()).toBe(true);
    t.editorStore.undo();
    expect(t.canUndo()).toBe(false);
    expect(t.graph().nodes["/src1"]).toBeUndefined();
  });

  describe("selection/toggle-flag and selection/display", () => {
    it("bypass toggles the selected nodes as one entry, then back", () => {
      const t = setup();
      t.select("/src", "/f");
      expect(t.run({ type: "selection/toggle-flag", flag: "bypass" })).toEqual({ ok: true, message: null });
      expect(t.graph().nodes["/src"]?.flags.bypass).toBe(true);
      expect(t.graph().nodes["/f"]?.flags.bypass).toBe(true);
      t.run({ type: "selection/toggle-flag", flag: "bypass" });
      expect(t.graph().nodes["/src"]?.flags.bypass).toBeUndefined();
      t.editorStore.undo();
      expect(t.graph().nodes["/f"]?.flags.bypass).toBe(true);
    });

    it("display goes to the one selected node, one undo entry; none or several selected change nothing", () => {
      const t = setup();
      expect(t.run({ type: "selection/display" })).toEqual({ ok: true, message: null });
      expect(t.canUndo()).toBe(false);
      t.select("/f", "/src");
      t.run({ type: "selection/display" });
      expect(t.canUndo()).toBe(false);
      t.select("/src");
      t.run({ type: "selection/display" });
      expect(t.graph().nodes["/src"]?.flags.display).toBe(true);
      expect(t.graph().nodes["/f"]?.flags.display).toBeUndefined();
      t.editorStore.undo();
      expect(t.graph().nodes["/f"]?.flags.display).toBe(true);
    });
  });

  describe("selection/template", () => {
    it("moves template to the one selected node, off its siblings, as one entry; several selected change nothing", () => {
      const t = setup();
      t.select("/src", "/f");
      t.run({ type: "selection/toggle-flag", flag: "template" });
      expect(t.graph().nodes["/src"]?.flags.template).toBe(true);
      t.run({ type: "selection/template" });
      expect(t.graph().nodes["/src"]?.flags.template).toBe(true);
      t.select("/f");
      t.run({ type: "selection/template" });
      expect(t.graph().nodes["/f"]?.flags.template).toBe(true);
      expect(t.graph().nodes["/src"]?.flags.template).toBeUndefined();
      t.run({ type: "selection/template" });
      expect(t.graph().nodes["/f"]?.flags.template).toBeUndefined();
      t.editorStore.undo();
      expect(t.graph().nodes["/f"]?.flags.template).toBe(true);
    });
  });

  describe("selection/collapse", () => {
    it("collapses into a subnet that becomes the selection; undo puts the nodes, positions and membership back", () => {
      const t = setup();
      const graphBefore = t.graph();
      t.select("/src", "/f");
      t.run({ type: "selection/collapse" });
      const subnetPath = t.state().selection.current;
      expect(subnetPath).not.toBeNull();
      if (subnetPath === null) return;
      expect(t.graph().nodes[`${subnetPath}/src`]).toBeDefined();
      // The moved nodes keep their positions inside; no dead key is left under the old path.
      expect(t.state().layout[`${subnetPath}/f`]).toEqual({ x: 0, y: 100 });
      expect(t.state().layout["/f"]).toBeUndefined();
      expect(t.state().boxes["/"]?.members).toEqual({});
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.graph()).toEqual(graphBefore);
      expect(t.state().layout["/src"]).toEqual({ x: 0, y: 0 });
      expect(t.state().layout["/f"]).toEqual({ x: 0, y: 100 });
      expect(t.state().boxes).toEqual(boxed);
      t.editorStore.redo();
      expect(t.graph().nodes[`${subnetPath}/f`]).toBeDefined();
    });

    it("a planner refusal leaves the state unchanged and says why", () => {
      const t = setup();
      // Nothing selected: nothing to collapse.
      const before = t.state();
      const result = t.run({ type: "selection/collapse" });
      expect(result.ok).toBe(false);
      expect(result.message).not.toBeNull();
      expect(t.state()).toBe(before);
      expect(t.seen.at(-1)).toMatchObject({ events: [], message: result.message });
      expect(t.canUndo()).toBe(false);
    });
  });

  it("fragment/paste pastes centred on the point and selects it, one entry", () => {
    const t = setup();
    const fragment = copyFragment(t.graph(), layout, "/", ["/src"]);
    if (fragment === null) throw new Error("nothing copied");
    t.run({ type: "fragment/paste", fragment, at: { x: 500, y: 500 } });
    expect(t.state().selection.nodes).toEqual(["/src1"]);
    expect(t.state().layout["/src1"]).toBeDefined();
    expect(t.canUndo()).toBe(true);
    t.editorStore.undo();
    expect(t.canUndo()).toBe(false);
    expect(t.graph().nodes["/src1"]).toBeUndefined();
  });

  it("node/add creates under the point wired to the current node, selected, one entry; redo puts it back at the same place", () => {
    const t = setup();
    t.select("/f");
    t.run({ type: "node/add", nodeType: "test::filter::v1", at: { x: 40, y: 400 } });
    const created = t.state().selection.current;
    if (created === null) throw new Error("nothing selected");
    expect(t.graph().wires).toContainEqual(wire("/f", created));
    const at = t.state().layout[created];
    expect(t.canUndo()).toBe(true);
    t.editorStore.undo();
    expect(t.canUndo()).toBe(false);
    expect(t.graph().nodes[created]).toBeUndefined();
    t.editorStore.redo();
    expect(t.state().layout[created]).toEqual(at);
  });

  describe("boxes and notes", () => {
    it("box/create boxes the selection; note/create puts a selected note at the point; item/set-text sets its text; one entry each", () => {
      const t = setup({ boxes: {} });
      t.select("/src");
      t.run({ type: "box/create" });
      expect(t.state().boxes["/"]?.members).toEqual({ "/src": "box1" });
      t.run({ type: "note/create", at: { x: 10, y: 20 } });
      const note = t.state().selectedItem;
      expect(note?.type).toBe("note");
      if (note === null) return;
      t.run({ type: "item/set-text", id: note.id, text: "hello" });
      expect(t.state().boxes["/"]?.notes[note.id]?.text).toBe("hello");
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.state().boxes["/"]?.notes[note.id]?.text).toBe("");
      t.editorStore.undo();
      expect(t.state().boxes["/"]?.notes[note.id]).toBeUndefined();
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.state().boxes).toEqual({});
      expect(t.run({ type: "item/set-text", id: "nope", text: "x" }).ok).toBe(false);
    });
  });

  describe("Parameter panel intents", () => {
    it("node/rename renames, re-keying position and selection, one entry; an invalid name is refused", () => {
      const t = setup();
      t.select("/src");
      t.run({ type: "node/rename", path: "/src", name: " source " });
      expect(t.graph().nodes["/source"]).toBeDefined();
      expect(t.state().layout["/source"]).toEqual({ x: 0, y: 0 });
      expect(t.state().selection.nodes).toEqual(["/source"]);
      expect(t.run({ type: "node/rename", path: "/source", name: "a b" }).ok).toBe(false);
      expect(t.run({ type: "node/rename", path: "/source", name: "source" })).toEqual({ ok: true, message: null });
      expect(t.editorStore.undo()).toBe(true);
      expect(t.canUndo()).toBe(false);
    });

    it("flag/set sets a flag, one entry; setting it to what it is does nothing", () => {
      const t = setup();
      t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
      expect(t.graph().nodes["/src"]?.flags.bypass).toBe(true);
      t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
      expect(t.run({ type: "flag/set", path: "/missing", flag: "bypass", value: true }).ok).toBe(false);
      expect(t.editorStore.undo()).toBe(true);
      expect(t.canUndo()).toBe(false);
    });

    it("parm/edit and wire/reorder dispatch the panel's commands, one entry each", async () => {
      const { parmTypes, knobsGraph, blendGraph } = await import("./test/parm-fixtures.js");
      const store = createStore({ graph: knobsGraph(), types: parmTypes });
      const knobs = createEditorStore({ store, types: parmTypes });
      knobs.dispatch({ type: "parm/edit", path: "/knobs", parm: "count", input: "7" });
      expect(store.getGraph().nodes["/knobs"]?.parms["count"]).toBe(7);
      // Empty text in a number field is nothing to store: no entry.
      knobs.dispatch({ type: "parm/edit", path: "/knobs", parm: "count", input: "" });
      expect(knobs.undo()).toBe(true);
      expect(knobs.canUndo()).toBe(false);

      const blendStore = createStore({ graph: blendGraph(), types: parmTypes });
      const blend = createEditorStore({ store: blendStore, types: parmTypes });
      blend.dispatch({ type: "wire/reorder", path: "/blend", input: 3, direction: "up" });
      const layers = blendStore.getGraph().wires.filter((w) => w.to.node === "/blend" && w.to.input > 0);
      expect(layers.find((w) => w.to.input === 2)?.from.node).toBe("/c");
      expect(blend.undo()).toBe(true);
      expect(blend.canUndo()).toBe(false);
    });

    it("subnet/extract puts the children where the subnet was, selected, one entry; undo puts the subnet and inner positions back", () => {
      const t = setup();
      const graphBefore = t.graph();
      t.run({ type: "subnet/extract", path: "/net" });
      expect(t.graph().nodes["/net"]).toBeUndefined();
      expect([...t.state().selection.nodes].sort()).toEqual(["/a", "/g"]);
      // Planned near the subnet, not the inner positions the reparent carried along.
      expect(t.state().layout["/a"]?.x).not.toBe(0);
      expect(t.state().layout["/net/a"]).toBeUndefined();
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.graph()).toEqual(graphBefore);
      expect(t.state().layout["/net/a"]).toEqual({ x: 0, y: 0 });
      expect(t.state().layout["/a"]).toBeUndefined();
    });
  });

  describe("without a pointer", () => {
    it("graph/edit with two commands is one entry, undone at once", () => {
      const t = setup();
      const graphBefore = t.graph();
      t.run({
        type: "graph/edit",
        commands: [
          { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "x" },
          { type: "flag/set", path: "/src", flag: "bypass", value: true },
        ],
      });
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.graph()).toEqual(graphBefore);
    });

    it("layout/move moves nodes, which join or leave boxes as on a drop, one entry", () => {
      const t = setup();
      t.run({ type: "layout/move", positions: { "/src": { x: 10, y: 10 }, "/f": { x: 900, y: 900 } } });
      expect(t.state().layout["/src"]).toEqual({ x: 10, y: 10 });
      expect(t.state().boxes["/"]?.members).toEqual({ "/src": "box1" });
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.state().layout["/src"]).toEqual({ x: 0, y: 0 });
      expect(t.state().boxes).toEqual(boxed);
      expect(t.run({ type: "layout/move", positions: { "/missing": { x: 0, y: 0 } } }).ok).toBe(false);
    });

    it("layout/arrange lays out the selected nodes from their top-left corner, one entry; undo puts them back", () => {
      const t = setup({ layout: { ...layout, "/src": { x: 40, y: 300 }, "/f": { x: 500, y: 20 } } });
      t.select("/src", "/f");
      t.run({ type: "layout/arrange" });
      expect(t.state().layout["/src"]).toEqual({ x: 40, y: 20 });
      expect(t.state().layout["/f"]?.x).toBe(40);
      expect(t.state().layout["/f"]?.y).toBeGreaterThan(20);
      expect(t.state().layout["/net"]).toEqual(layout["/net"]);
      expect(t.seen.at(-1)?.events).toContainEqual({ type: "layout:changed", paths: ["/f", "/src"] });
      t.editorStore.undo();
      expect(t.state().layout["/src"]).toEqual({ x: 40, y: 300 });
      expect(t.canUndo()).toBe(false);
    });

    it("layout/arrange with nothing selected lays out the whole current network; tidy nodes make no entry", () => {
      const t = setup({ navigation: { network: "/net", views: {} }, layout: { ...layout, "/net/g": { x: 70, y: 400 } } });
      t.run({ type: "layout/arrange" });
      expect(t.state().layout["/net/g"]?.x).toBe(0);
      expect(t.state().layout["/net/g"]?.y).toBeLessThan(400);
      expect(t.canUndo()).toBe(true);
      const before = t.state();
      t.run({ type: "layout/arrange" });
      expect(t.state()).toBe(before);
    });

    it("probe: a move, a foreign rename, undo: the position goes back under the new path, no dead key", () => {
      const t = setup();
      t.run({ type: "layout/move", positions: { "/src": { x: 50, y: 0 } } });
      t.store.dispatch([{ type: "node/rename", path: "/src", name: "s2" }]);
      expect(t.canUndo()).toBe(true);
      t.editorStore.undo();
      expect(t.canUndo()).toBe(false);
      expect(t.state().layout["/s2"]).toEqual({ x: 0, y: 0 });
      expect(t.state().layout["/src"]).toBeUndefined();
    });
  });

  describe("navigation", () => {
    it("pan, zoom and frame change the current view; enter, up and go change the network; none is an entry", () => {
      const t = setup({ navigation: { network: "/", views: { "/": { x: 0, y: 0, scale: 1 } } } });
      t.run({ type: "view/pan", by: { x: 10, y: 5 } });
      expect(t.state().navigation.views["/"]).toEqual({ x: 10, y: 5, scale: 1 });
      t.run({ type: "view/zoom", at: { x: 0, y: 0 }, factor: 2 });
      expect(t.state().navigation.views["/"]?.scale).toBe(2);
      t.run({ type: "view/frame", size: { width: 800, height: 600 } });
      expect(t.seen.at(-1)?.events).toEqual([{ type: "view:changed" }]);
      t.run({ type: "network/enter", path: "/net" });
      expect(t.state().navigation.network).toBe("/net");
      t.run({ type: "network/up" });
      expect(t.state().navigation.network).toBe("/");
      expect(t.state().selection).toEqual(selectNode("/net"));
      t.run({ type: "network/go", path: "/net" });
      expect(t.state().navigation.network).toBe("/net");
      expect(t.canUndo()).toBe(false);
    });
  });
});

describe("the editor store's history", () => {
  it("notifies history:changed when undo or redo becomes possible or impossible", () => {
    const t = setup();
    const changed = () => t.seen.at(-1)?.events.some((event) => event.type === "history:changed");
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
    expect(changed()).toBe(true);
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: false });
    expect(changed()).toBe(false);
    t.editorStore.undo();
    expect(changed()).toBe(true);
    expect(t.editorStore.canRedo()).toBe(true);
  });

  it("an undo whose inverse no longer applies is refused with a message, the state unchanged", () => {
    const t = setup();
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
    t.store.dispatch([{ type: "node/delete", path: "/src" }]);
    const before = t.state();
    const graphBefore = t.graph();
    expect(t.editorStore.undo()).toBe(false);
    expect(t.state()).toBe(before);
    expect(t.graph()).toBe(graphBefore);
    expect(t.seen.at(-1)?.events).toEqual([]);
    expect(t.seen.at(-1)?.message).toMatch(/undo/i);
    expect(t.editorStore.canUndo()).toBe(true);
  });

  it("an undo that changed another network says so in its message", () => {
    const t = setup({ navigation: { network: "/net", views: {} } });
    t.run({ type: "flag/set", path: "/net/a", flag: "bypass", value: true });
    t.run({ type: "network/up" });
    t.editorStore.undo();
    expect(t.seen.at(-1)?.message).toBe("Undo: set bypass on a in /net");
    t.editorStore.redo();
    expect(t.seen.at(-1)?.message).toBe("Redo: set bypass on a in /net");
  });

  it("replace and a foreign store.replace clear the history", () => {
    const t = setup();
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
    t.editorStore.replace(sample(), { layout, boxes: {}, navigation: { network: "/", views: {} } });
    expect(t.editorStore.canUndo()).toBe(false);
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
    t.store.replace(sample());
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("a foreign dispatch is followed but not recorded; existing entries stay", () => {
    const t = setup();
    t.run({ type: "flag/set", path: "/src", flag: "bypass", value: true });
    t.store.dispatch([{ type: "node/create", nodeType: "test::source::v1", parent: "/", name: "other" }]);
    expect(t.state().layout["/other"]).toBeDefined();
    expect(t.editorStore.undo()).toBe(true);
    expect(t.graph().nodes["/src"]?.flags.bypass).not.toBe(true);
    expect(t.graph().nodes["/other"]).toBeDefined();
    expect(t.canUndo()).toBe(false);
  });
});

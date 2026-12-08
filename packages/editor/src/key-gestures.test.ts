import { createStore, type Graph, type Path } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore } from "./editor-store.js";
import { keyAction as actionFor } from "./key-gestures.js";
import { matchKey, resolveKeymap, type KeyPress, type ResolvedKeymap } from "./keymap.js";
import { EMPTY_SELECTION, type Selection } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, subnet, types, wire } from "./test/fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);

const mac = resolveKeymap({}, "mac");
const other = resolveKeymap({}, "other");

/** A key press goes through the keymap (macOS defaults unless given), then to `keyAction`. */
function keyAction(press: KeyPress, ...rest: [Selection, Graph, Path, ResolvedKeymap?]) {
  const [selection, graphNow, network, keymap = mac] = rest;
  return actionFor(matchKey(press, keymap), selection, graphNow, network);
}

function press(key: string, modifiers: Partial<Omit<KeyPress, "key">> = {}): KeyPress {
  return { key, meta: false, ctrl: false, shift: false, ...modifiers };
}

describe("keyAction", () => {
  it("deletes the selected wire in one transaction", () => {
    const action = keyAction(press("Delete"), selectWire({ node: "/f", input: 0 }), graph, "/");
    expect(action).toEqual({ kind: "transaction", commands: [{ type: "wire/disconnect", to: { node: "/f", input: 0 } }] });
  });

  it("deletes the selected node in one transaction, with Backspace too", () => {
    const action = keyAction(press("Backspace"), selectNode("/src"), graph, "/");
    expect(action).toEqual({ kind: "transaction", commands: [{ type: "node/delete", path: "/src" }] });

    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types });
    if (action?.kind !== "transaction") throw new Error("expected a transaction");
    expect(editorStore.dispatch({ type: "graph/edit", commands: action.commands }).ok).toBe(true);
    expect(store.getGraph().nodes["/src"]).toBeUndefined();
    expect(store.getGraph().wires).toEqual([]);
    editorStore.undo();
    expect(store.getGraph()).toEqual(graph);
    expect(editorStore.canUndo()).toBe(false);
  });

  it("deletes every selected node in one transaction", () => {
    const action = keyAction(press("Delete"), selectNodes(["/src", "/f"]), graph, "/");
    expect(action).toEqual({
      kind: "transaction",
      commands: [
        { type: "node/delete", path: "/src" },
        { type: "node/delete", path: "/f" },
      ],
    });
  });

  it("disconnects a selected multi-input wire in one transaction; the list compacts", () => {
    const merged = graphOf({ "/a": node("source"), "/b": node("source"), "/m": node("merge", { display: true }) }, [
      wire("/a", "/m", 0),
      wire("/b", "/m", 1),
    ]);
    const action = keyAction(press("Delete"), selectWire({ node: "/m", input: 0 }), merged, "/");
    expect(action).toEqual({ kind: "transaction", commands: [{ type: "wire/disconnect", to: { node: "/m", input: 0 } }] });
    const store = createStore({ graph: merged, types });
    const editorStore = createEditorStore({ store, types });
    if (action?.kind !== "transaction") throw new Error("expected a transaction");
    expect(editorStore.dispatch({ type: "graph/edit", commands: action.commands }).ok).toBe(true);
    expect(store.getGraph().wires).toEqual([wire("/b", "/m", 0)]);
    editorStore.undo();
    expect(store.getGraph()).toEqual(merged);
  });

  it("does nothing without a selection or when the selection is stale", () => {
    expect(keyAction(press("Delete"), EMPTY_SELECTION, graph, "/")).toBeNull();
    expect(keyAction(press("Delete"), selectNode("/gone"), graph, "/")).toBeNull();
    expect(keyAction(press("Delete"), selectWire({ node: "/src", input: 0 }), graph, "/")).toBeNull();
  });

  it("maps Mod+Z to undo and Mod+Shift+Z to redo: Cmd on macOS, Ctrl elsewhere", () => {
    expect(keyAction(press("z", { meta: true }), EMPTY_SELECTION, graph, "/")).toEqual({ kind: "undo" });
    expect(keyAction(press("z", { ctrl: true }), EMPTY_SELECTION, graph, "/", other)).toEqual({ kind: "undo" });
    expect(keyAction(press("z", { ctrl: true }), EMPTY_SELECTION, graph, "/")).toBeNull();
    expect(keyAction(press("Z", { meta: true, shift: true }), EMPTY_SELECTION, graph, "/")).toEqual({ kind: "redo" });
    expect(keyAction(press("Z", { ctrl: true, shift: true }), EMPTY_SELECTION, graph, "/", other)).toEqual({ kind: "redo" });
  });

  it("selects every node of the network with Mod+A, keeping the current node", () => {
    const nested = graphOf({ ...graph.nodes, "/src/inner": node("source") }, [...graph.wires]);
    expect(keyAction(press("a", { meta: true }), selectNode("/src"), nested, "/")).toEqual({
      kind: "select",
      selection: { nodes: ["/f", "/src"], current: "/src", wire: null },
    });
    expect(keyAction(press("a", { ctrl: true }), selectWire({ node: "/f", input: 0 }), nested, "/", other)).toEqual({
      kind: "select",
      selection: { nodes: ["/f", "/src"], current: "/src", wire: null },
    });
    expect(keyAction(press("a", { meta: true }), EMPTY_SELECTION, nested, "/src")).toEqual({
      kind: "select",
      selection: selectNode("/src/inner"),
    });
  });

  it("opens the Tab menu on a plain Tab", () => {
    expect(keyAction(press("Tab"), EMPTY_SELECTION, graph, "/")).toEqual({ kind: "tab-menu" });
    expect(keyAction(press("Tab", { shift: true }), EMPTY_SELECTION, graph, "/")).toBeNull();
    expect(keyAction(press("Tab", { meta: true }), EMPTY_SELECTION, graph, "/")).toBeNull();
  });

  it("enters the selected subnet with I", () => {
    const withSubnet = graphOf({ "/src": node("source"), "/net": subnet() });
    expect(keyAction(press("i"), selectNode("/net"), withSubnet, "/")).toEqual({ kind: "enter", path: "/net" });
    expect(keyAction(press("I"), selectNode("/net"), withSubnet, "/")).toEqual({ kind: "enter", path: "/net" });
    // The current node decides, as for the Parameter panel.
    expect(keyAction(press("i"), selectNodes(["/src", "/net"], "/net"), withSubnet, "/")).toEqual({ kind: "enter", path: "/net" });
    expect(keyAction(press("i"), selectNodes(["/net", "/src"], "/src"), withSubnet, "/")).toBeNull();
    expect(keyAction(press("i"), EMPTY_SELECTION, withSubnet, "/")).toBeNull();
    expect(keyAction(press("i", { meta: true }), selectNode("/net"), withSubnet, "/")).toBeNull();
  });

  it("goes up with U", () => {
    expect(keyAction(press("u"), EMPTY_SELECTION, graph, "/")).toEqual({ kind: "up" });
    expect(keyAction(press("u", { ctrl: true }), EMPTY_SELECTION, graph, "/")).toBeNull();
  });

  it("copies, cuts and pastes with Mod+C, Mod+X and Mod+V", () => {
    expect(keyAction(press("c", { meta: true }), selectNode("/src"), graph, "/")).toEqual({ kind: "copy" });
    expect(keyAction(press("x", { ctrl: true }), selectNode("/src"), graph, "/", other)).toEqual({
      kind: "cut",
      commands: [{ type: "node/delete", path: "/src" }],
    });
    expect(keyAction(press("v", { meta: true }), EMPTY_SELECTION, graph, "/")).toEqual({ kind: "paste" });
    // Copy and cut need selected nodes; a wire alone is not copied.
    expect(keyAction(press("c", { meta: true }), EMPTY_SELECTION, graph, "/")).toBeNull();
    expect(keyAction(press("x", { meta: true }), selectWire({ node: "/f", input: 0 }), graph, "/")).toBeNull();
    expect(keyAction(press("c"), selectNode("/src"), graph, "/")).toBeNull();
  });

  it("cut deletes as one entry; undo restores the nodes, wires and positions", () => {
    const chain = graphOf({ "/a": node("source"), "/b": node("filter"), "/c": node("filter", { display: true }) }, [
      wire("/a", "/b"),
      wire("/b", "/c"),
    ]);
    const layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 80 }, "/c": { x: 0, y: 160 } };
    const action = keyAction(press("x", { meta: true }), selectNode("/b"), chain, "/");
    if (action?.kind !== "cut") throw new Error("expected a cut");
    const store = createStore({ graph: chain, types });
    const editorStore = createEditorStore({ store, types, data: { layout, boxes: {}, navigation: { network: "/", views: {} } } });
    expect(editorStore.dispatch({ type: "graph/edit", commands: action.commands }).ok).toBe(true);
    expect(store.getGraph().nodes["/b"]).toBeUndefined();
    expect(store.getGraph().wires).toEqual([wire("/a", "/c")]);
    editorStore.undo();
    expect(store.getGraph()).toEqual(chain);
    expect(editorStore.getState().layout["/b"]).toEqual({ x: 0, y: 80 });
  });

  it("collapses the selection with Shift+C", () => {
    expect(keyAction(press("C", { shift: true }), selectNode("/src"), graph, "/")).toEqual({ kind: "collapse" });
    expect(keyAction(press("c"), selectNode("/src"), graph, "/")).toBeNull();
    expect(keyAction(press("C", { shift: true, meta: true }), selectNode("/src"), graph, "/")).toBeNull();
  });

  it("follows an overridden keymap", () => {
    const keymap = resolveKeymap({ delete: "X", undo: "Mod+U" }, "mac");
    expect(keyAction(press("x"), selectNode("/src"), graph, "/", keymap)).toEqual({ kind: "transaction", commands: [{ type: "node/delete", path: "/src" }] });
    expect(keyAction(press("Delete"), selectNode("/src"), graph, "/", keymap)).toBeNull();
    expect(keyAction(press("u", { meta: true }), EMPTY_SELECTION, graph, "/", keymap)).toEqual({ kind: "undo" });
    expect(keyAction(press("u"), EMPTY_SELECTION, graph, "/", keymap)).toEqual({ kind: "up" });
  });

  it("leaves other keys alone", () => {
    expect(keyAction(press("z"), EMPTY_SELECTION, graph, "/")).toBeNull();
    expect(keyAction(press("a"), selectNode("/src"), graph, "/")).toBeNull();
    expect(keyAction(press("b", { meta: true }), selectNode("/src"), graph, "/")).toBeNull();
    expect(keyAction(press("Backspace", { meta: true }), selectNode("/src"), graph, "/")).toBeNull();
  });
});

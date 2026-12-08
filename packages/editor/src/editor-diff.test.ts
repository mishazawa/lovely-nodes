import { describe, expect, it } from "vitest";
import type { NetworkBox, NetworkBoxesAndNotes } from "./boxes-notes.js";
import { diffEditorStates } from "./editor-diff.js";
import type { EditorState } from "./editor-state.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode } from "./selection.js";

const box: NetworkBox = { rect: { x: 0, y: 0, width: 300, height: 200 }, title: "", colour: "#5b6573", collapsed: false };

const base: EditorState = {
  layout: { "/a": { x: 0, y: 0 }, "/b": { x: 100, y: 0 } },
  boxes: { "/": { boxes: { box1: box }, notes: {}, members: { "/a": "box1" } } },
  appearance: {},
  navigation: { network: "/", views: { "/": { x: 0, y: 0, scale: 1 } } },
  selection: EMPTY_SELECTION,
  selectedItem: null,
  overlay: null,
};

describe("diffEditorStates", () => {
  it("finds nothing between a state and itself, or an equal copy", () => {
    expect(diffEditorStates(base, base)).toEqual({ positions: [], networks: [], appearance: [], events: [] });
    const copy: EditorState = { ...base, selection: { nodes: [], current: null, wire: null } };
    expect(diffEditorStates(base, copy).events).toEqual([]);
  });

  it("gives layout:changed with only the moved node", () => {
    const moved = { ...base, layout: { ...base.layout, "/b": { x: 150, y: 0 } } };
    expect(diffEditorStates(base, moved)).toEqual({
      positions: ["/b"],
      networks: [],
      appearance: [],
      events: [{ type: "layout:changed", paths: ["/b"] }],
    });
  });

  it("counts a position got or lost as a change", () => {
    const changed = { ...base, layout: { "/a": { x: 0, y: 0 }, "/c": { x: 0, y: 0 } } };
    expect(diffEditorStates(base, changed).positions).toEqual(["/b", "/c"]);
  });

  it("gives appearance:changed with the nodes whose colour changed (ADR 0033)", () => {
    const coloured = { ...base, appearance: { "/a": { colour: "#7a3b3b" } } };
    expect(diffEditorStates(base, coloured).events).toEqual([{ type: "appearance:changed", paths: ["/a"] }]);
    const recoloured = { ...coloured, appearance: { "/b": { colour: "#7a3b3b" } } };
    expect(diffEditorStates(coloured, recoloured).appearance).toEqual(["/a", "/b"]);
  });

  it("gives boxes:changed with the networks whose items changed", () => {
    const sub: NetworkBoxesAndNotes = { boxes: {}, notes: {}, members: {} };
    const changed = { ...base, boxes: { "/": { ...base.boxes["/"]!, members: {} }, "/net": sub } };
    expect(diffEditorStates(base, changed).events).toEqual([{ type: "boxes:changed", networks: ["/", "/net"] }]);
  });

  it("skips a network that is the same object without looking inside it", () => {
    const untouchable = {} as NetworkBoxesAndNotes;
    Object.defineProperty(untouchable, "boxes", {
      get() {
        throw new Error("looked inside");
      },
    });
    const before = { ...base, boxes: { "/": base.boxes["/"]!, "/net": untouchable } };
    const after = { ...before, boxes: { "/": { ...base.boxes["/"]!, members: {} }, "/net": untouchable } };
    expect(diffEditorStates(before, after).networks).toEqual(["/"]);
  });

  it("gives network:changed for another network, view:changed for a pan in the same one", () => {
    const entered = { ...base, navigation: { network: "/net", views: base.navigation.views } };
    expect(diffEditorStates(base, entered).events).toEqual([{ type: "network:changed", network: "/net" }]);
    const panned = { ...base, navigation: { network: "/", views: { "/": { x: 10, y: 0, scale: 1 } } } };
    expect(diffEditorStates(base, panned).events).toEqual([{ type: "view:changed" }]);
    // A view stored for another network is not a change of the current view.
    const other = { ...base, navigation: { network: "/", views: { ...base.navigation.views, "/net": { x: 1, y: 1, scale: 1 } } } };
    expect(diffEditorStates(base, other).events).toEqual([]);
  });

  it("gives selection:changed for nodes and for a box or note, overlay:changed for what is open", () => {
    expect(diffEditorStates(base, { ...base, selection: selectNode("/a") }).events).toEqual([{ type: "selection:changed" }]);
    expect(diffEditorStates(base, { ...base, selectedItem: { type: "box", id: "box1" } }).events).toEqual([
      { type: "selection:changed" },
    ]);
    const menu = { ...base, overlay: { type: "tab-menu", at: { x: 1, y: 2 } } as const };
    expect(diffEditorStates(base, menu).events).toEqual([{ type: "overlay:changed" }]);
    const sameMenu = { ...base, overlay: { type: "tab-menu", at: { x: 1, y: 2 } } as const };
    expect(diffEditorStates(menu, sameMenu).events).toEqual([]);
  });
});

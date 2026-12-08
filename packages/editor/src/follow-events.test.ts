import { applyTransaction, type Command, type Graph, type StoreEvent } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { BoxesAndNotes, NetworkBox } from "./boxes-notes.js";
import type { EditorState } from "./editor-state.js";
import { followEvents } from "./follow-events.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNodes } from "./selection.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

const box: NetworkBox = { rect: { x: 0, y: 0, width: 300, height: 200 }, title: "", colour: "#5b6573", collapsed: false };

/** /src at the root; /net a subnet holding /net/a (in box1) and /net/b. */
const graph = graphOf({ "/src": node("source"), "/net": subnet(), "/net/a": node("source"), "/net/b": node("source") });

const boxes: BoxesAndNotes = { "/net": { boxes: { box1: box }, notes: {}, members: { "/net/a": "box1" } } };

/** Inside /net with /net/a selected, box1 selected and a node menu open on /net/a. */
const inside: EditorState = {
  layout: { "/src": { x: 0, y: 0 }, "/net": { x: 0, y: 100 }, "/net/a": { x: 10, y: 10 }, "/net/b": { x: 200, y: 10 } },
  boxes,
  appearance: { "/net/a": { colour: "#7a3b3b" } },
  navigation: { network: "/net", views: { "/net": { x: 1, y: 2, scale: 1 } } },
  selection: selectNodes(["/net/a"]),
  selectedItem: { type: "box", id: "box1" },
  overlay: { type: "node-menu", path: "/net/a", at: { x: 5, y: 5 } },
};

function run(commands: Command[], from: Graph = graph): { graph: Graph; events: readonly StoreEvent[] } {
  const result = applyTransaction(from, commands, types);
  if (!result.ok) throw new Error("refused");
  return { graph: result.graph, events: result.events };
}

describe("followEvents", () => {
  it("re-keys positions, memberships, the selection, the views and the current network on a rename", () => {
    const { graph: renamed, events } = run([{ type: "node/rename", path: "/net", name: "grp" }]);
    const next = followEvents(inside, events, renamed, types);
    expect(next.layout["/grp/a"]).toEqual({ x: 10, y: 10 });
    expect(next.layout["/net/a"]).toBeUndefined();
    expect(next.boxes["/grp"]?.members).toEqual({ "/grp/a": "box1" });
    expect(next.selection.nodes).toEqual(["/grp/a"]);
    expect(next.navigation).toEqual({ network: "/grp", views: { "/grp": { x: 1, y: 2, scale: 1 } } });
    // Still in the same network: the selected box and the open menu stay, the menu on the renamed node.
    expect(next.selectedItem).toEqual({ type: "box", id: "box1" });
    expect(next.overlay).toEqual({ type: "node-menu", path: "/grp/a", at: { x: 5, y: 5 } });
  });

  it("keeps a deleted node's position and drops its membership and selection", () => {
    const { graph: deleted, events } = run([{ type: "node/delete", path: "/net/a" }]);
    const next = followEvents(inside, events, deleted, types);
    expect(next.layout["/net/a"]).toEqual({ x: 10, y: 10 });
    expect(next.boxes["/net"]?.members).toEqual({});
    expect(next.selection).toEqual(EMPTY_SELECTION);
    // The menu named the deleted node.
    expect(next.overlay).toBeNull();
    expect(next.selectedItem).toEqual({ type: "box", id: "box1" });
  });

  it("sends the navigation up when the current subnet is deleted, closing what was open", () => {
    const { graph: deleted, events } = run([{ type: "node/delete", path: "/net" }]);
    const next = followEvents(inside, events, deleted, types);
    expect(next.navigation.network).toBe("/");
    expect(next.selectedItem).toBeNull();
    expect(next.overlay).toBeNull();
  });

  it("gives a created node a position, in any network", () => {
    const { graph: created, events } = run([{ type: "node/create", nodeType: "test::source::v1", parent: "/net", name: "c" }]);
    const next = followEvents(inside, events, created, types);
    expect(next.layout["/net/c"]).toBeDefined();
    expect(next.layout["/src"]).toBe(inside.layout["/src"]);
  });

  it("returns the state itself when nothing it holds changed", () => {
    const { graph: flagged, events } = run([{ type: "flag/set", path: "/src", flag: "bypass", value: true }]);
    expect(followEvents(inside, events, flagged, types)).toBe(inside);
  });

  describe("on graph:replaced", () => {
    const replaced: StoreEvent[] = [{ type: "graph:replaced" }];

    it("keeps the data of paths that still exist, empties the selection and closes what was open", () => {
      const next = graphOf({ "/src": node("source"), "/net": subnet(), "/net/b": node("source"), "/new": node("source") });
      const state = followEvents(inside, replaced, next, types);
      expect(state.layout["/src"]).toEqual({ x: 0, y: 0 });
      expect(state.layout["/net/b"]).toEqual({ x: 200, y: 10 });
      expect(state.layout["/net/a"]).toBeUndefined();
      expect(state.layout["/new"]).toBeDefined();
      expect(state.boxes["/net"]?.members).toEqual({});
      expect(state.navigation).toEqual(inside.navigation);
      expect(state.selection).toEqual(EMPTY_SELECTION);
      expect(state.selectedItem).toBeNull();
      expect(state.overlay).toBeNull();
    });

    it("goes to the root when the current subnet is gone, even with an ancestor network left", () => {
      const deep: EditorState = { ...inside, navigation: { network: "/net/inner", views: {} } };
      const withInner = graphOf({ "/net": subnet(), "/net/inner": subnet() });
      expect(followEvents(deep, replaced, withInner, types).navigation.network).toBe("/net/inner");
      const without = graphOf({ "/net": subnet() });
      expect(followEvents(deep, replaced, without, types).navigation.network).toBe("/");
    });
  });
});

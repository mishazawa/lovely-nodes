import { applyCommand, applyTransaction, type Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, type Selection } from "./scene.js";
import { followSelection } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { subnet, subnetTypes } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter") }, [wire("/src", "/f")]);

describe("followSelection", () => {
  it("keeps a selection that is still in the graph, unchanged", () => {
    const selection: Selection = { node: "/src", wire: null };
    expect(followSelection(selection, [], graph, types)).toBe(selection);
  });

  it("follows a rename of the selected node or the selected wire's input end", () => {
    const renamed = graphOf({ "/src": node("source"), "/g": node("filter") }, [wire("/src", "/g")]);
    const events = [{ type: "node:renamed" as const, renames: [{ from: "/f", to: "/g" }] }];
    expect(followSelection({ node: "/f", wire: null }, events, renamed, types)).toEqual({ node: "/g", wire: null });
    expect(followSelection({ node: null, wire: { node: "/f", input: 0 } }, events, renamed, types)).toEqual({
      node: null,
      wire: { node: "/g", input: 0 },
    });
  });

  it("follows a reparent of the selected node or a wire inside the moved subtree, and back on undo", () => {
    const before = graphOf({ "/net": subnet(), "/net/a": node("source"), "/net/b": node("filter"), "/dest": subnet() }, [
      wire("/net/a", "/net/b"),
    ]);
    const result = applyCommand(before, { type: "node/reparent", path: "/net", parent: "/dest" }, subnetTypes);
    if (!result.ok) throw new Error("fixture");
    expect(followSelection({ node: "/net", wire: null }, result.events, result.graph, subnetTypes)).toEqual({
      node: "/dest/net",
      wire: null,
    });
    const onWire: Selection = { node: null, wire: { node: "/net/b", input: 0 } };
    const moved = followSelection(onWire, result.events, result.graph, subnetTypes);
    expect(moved).toEqual({ node: null, wire: { node: "/dest/net/b", input: 0 } });

    const undo = applyTransaction(result.graph, result.inverse, subnetTypes);
    if (!undo.ok) throw new Error("fixture");
    expect(followSelection(moved, undo.events, undo.graph, subnetTypes)).toEqual(onWire);
  });

  it("drops a deleted node or a disconnected wire", () => {
    const without = graphOf({ "/f": node("filter") });
    expect(followSelection({ node: "/src", wire: null }, [], without, types)).toEqual(EMPTY_SELECTION);
    expect(followSelection({ node: null, wire: { node: "/f", input: 0 } }, [], without, types)).toEqual(EMPTY_SELECTION);
  });

  describe("a selected multi-input wire", () => {
    const merged = graphOf({ "/a": node("source"), "/b": node("source"), "/c": node("source"), "/m": node("merge") }, [
      wire("/a", "/m", 0),
      wire("/b", "/m", 1),
      wire("/c", "/m", 2),
    ]);
    const onC: Selection = { node: null, wire: { node: "/m", input: 2 } };

    function follow(selection: Selection, commands: readonly Command[]): Selection {
      const result = applyTransaction(merged, commands, types);
      if (!result.ok) throw new Error("fixture");
      return followSelection(selection, result.events, result.graph, types);
    }

    it("follows a reorder", () => {
      expect(follow(onC, [{ type: "wire/reorder", node: "/m", from: 2, to: 0 }]).wire).toEqual({ node: "/m", input: 0 });
      expect(follow(onC, [{ type: "wire/reorder", node: "/m", from: 0, to: 2 }]).wire).toEqual({ node: "/m", input: 1 });
    });

    it("shifts down when an earlier wire is removed, and is dropped when it is removed itself", () => {
      expect(follow(onC, [{ type: "wire/disconnect", to: { node: "/m", input: 0 } }]).wire).toEqual({ node: "/m", input: 1 });
      expect(follow({ node: null, wire: { node: "/m", input: 1 } }, [{ type: "wire/disconnect", to: { node: "/m", input: 1 } }])).toEqual(
        EMPTY_SELECTION,
      );
    });

    it("stays put when an earlier wire is replaced", () => {
      const replace: Command = { type: "wire/connect", from: { node: "/c", output: 0 }, to: { node: "/m", input: 0 } };
      expect(follow(onC, [replace])).toBe(onC);
    });
  });

  it("clears on graph:replaced", () => {
    expect(followSelection({ node: "/src", wire: null }, [{ type: "graph:replaced" }], graph, types)).toEqual(EMPTY_SELECTION);
  });
});

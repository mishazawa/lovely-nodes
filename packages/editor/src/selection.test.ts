import { applyCommand, applyTransaction, type Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, type Selection } from "./scene.js";
import { addNodes, followSelection, removeNodes, selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { subnet, subnetTypes } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter") }, [wire("/src", "/f")]);

describe("selection sets", () => {
  it("selects one node as current, or one wire with no nodes", () => {
    expect(selectNode("/a")).toEqual({ nodes: ["/a"], current: "/a", wire: null });
    expect(selectWire({ node: "/f", input: 0 })).toEqual({ nodes: [], current: null, wire: { node: "/f", input: 0 } });
  });

  it("selects a list without repeats; current is the one asked for when listed, else the last", () => {
    expect(selectNodes(["/a", "/b", "/a"], "/a")).toEqual({ nodes: ["/a", "/b"], current: "/a", wire: null });
    expect(selectNodes(["/a", "/b"], "/z")).toEqual({ nodes: ["/a", "/b"], current: "/b", wire: null });
    expect(selectNodes([])).toEqual(EMPTY_SELECTION);
  });

  it("adds nodes, dropping a selected wire; the current node stays unless another is named", () => {
    const one = selectNode("/a");
    expect(addNodes(one, ["/b", "/a"])).toEqual({ nodes: ["/a", "/b"], current: "/a", wire: null });
    expect(addNodes(one, ["/b"], "/b")).toEqual({ nodes: ["/a", "/b"], current: "/b", wire: null });
    expect(addNodes(selectWire({ node: "/f", input: 0 }), ["/b", "/c"])).toEqual({ nodes: ["/b", "/c"], current: "/c", wire: null });
    expect(addNodes(one, [])).toBe(one);
  });

  it("removes nodes; when the current one goes, the last remaining becomes current", () => {
    const three = selectNodes(["/a", "/b", "/c"], "/b");
    expect(removeNodes(three, ["/a"])).toEqual({ nodes: ["/b", "/c"], current: "/b", wire: null });
    expect(removeNodes(three, ["/b"])).toEqual({ nodes: ["/a", "/c"], current: "/c", wire: null });
    expect(removeNodes(three, ["/a", "/b", "/c"])).toEqual(EMPTY_SELECTION);
    expect(removeNodes(three, ["/z"])).toBe(three);
  });
});

describe("followSelection", () => {
  it("keeps a selection that is still in the graph, unchanged", () => {
    const selection = selectNodes(["/src", "/f"]);
    expect(followSelection(selection, [], graph, types)).toBe(selection);
  });

  it("follows a rename of selected nodes, the current node and the selected wire's input end", () => {
    const renamed = graphOf({ "/src": node("source"), "/g": node("filter") }, [wire("/src", "/g")]);
    const events = [{ type: "node:renamed" as const, renames: [{ from: "/f", to: "/g" }] }];
    expect(followSelection(selectNodes(["/f", "/src"], "/f"), events, renamed, types)).toEqual({
      nodes: ["/g", "/src"],
      current: "/g",
      wire: null,
    });
    expect(followSelection(selectWire({ node: "/f", input: 0 }), events, renamed, types)).toEqual(selectWire({ node: "/g", input: 0 }));
  });

  it("follows a reparent of the selected node or a wire inside the moved subtree, and back on undo", () => {
    const before = graphOf({ "/net": subnet(), "/net/a": node("source"), "/net/b": node("filter"), "/dest": subnet() }, [
      wire("/net/a", "/net/b"),
    ]);
    const result = applyCommand(before, { type: "node/reparent", path: "/net", parent: "/dest" }, subnetTypes);
    if (!result.ok) throw new Error("fixture");
    expect(followSelection(selectNode("/net"), result.events, result.graph, subnetTypes)).toEqual(selectNode("/dest/net"));
    const onWire: Selection = selectWire({ node: "/net/b", input: 0 });
    const moved = followSelection(onWire, result.events, result.graph, subnetTypes);
    expect(moved).toEqual(selectWire({ node: "/dest/net/b", input: 0 }));

    const undo = applyTransaction(result.graph, result.inverse, subnetTypes);
    if (!undo.ok) throw new Error("fixture");
    expect(followSelection(moved, undo.events, undo.graph, subnetTypes)).toEqual(onWire);
  });


  it("drops deleted nodes (the current one passes to the last remaining) and a disconnected wire", () => {
    const without = graphOf({ "/f": node("filter") });
    expect(followSelection(selectNode("/src"), [], without, types)).toEqual(EMPTY_SELECTION);
    expect(followSelection(selectNodes(["/f", "/src"], "/src"), [], without, types)).toEqual(selectNode("/f"));
    expect(followSelection(selectWire({ node: "/f", input: 0 }), [], without, types)).toEqual(EMPTY_SELECTION);
  });

  describe("a selected multi-input wire", () => {
    const merged = graphOf({ "/a": node("source"), "/b": node("source"), "/c": node("source"), "/m": node("merge") }, [
      wire("/a", "/m", 0),
      wire("/b", "/m", 1),
      wire("/c", "/m", 2),
    ]);
    const onC: Selection = selectWire({ node: "/m", input: 2 });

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
      expect(follow(selectWire({ node: "/m", input: 1 }), [{ type: "wire/disconnect", to: { node: "/m", input: 1 } }])).toEqual(
        EMPTY_SELECTION,
      );
    });

    it("stays put when an earlier wire is replaced", () => {
      const replace: Command = { type: "wire/connect", from: { node: "/c", output: 0 }, to: { node: "/m", input: 0 } };
      expect(follow(onC, [replace])).toBe(onC);
    });
  });

  it("clears on graph:replaced", () => {
    expect(followSelection(selectNode("/src"), [{ type: "graph:replaced" }], graph, types)).toEqual(EMPTY_SELECTION);
  });
});

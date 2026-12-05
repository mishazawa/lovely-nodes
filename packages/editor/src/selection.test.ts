import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, type Selection } from "./scene.js";
import { followSelection } from "./selection.js";
import { graphOf, node, wire } from "./test/fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter") }, [wire("/src", "/f")]);

describe("followSelection", () => {
  it("keeps a selection that is still in the graph, unchanged", () => {
    const selection: Selection = { node: "/src", wire: null };
    expect(followSelection(selection, [], graph)).toBe(selection);
  });

  it("follows a rename of the selected node or the selected wire's input end", () => {
    const renamed = graphOf({ "/src": node("source"), "/g": node("filter") }, [wire("/src", "/g")]);
    const events = [{ type: "node:renamed" as const, renames: [{ from: "/f", to: "/g" }] }];
    expect(followSelection({ node: "/f", wire: null }, events, renamed)).toEqual({ node: "/g", wire: null });
    expect(followSelection({ node: null, wire: { node: "/f", input: 0 } }, events, renamed)).toEqual({
      node: null,
      wire: { node: "/g", input: 0 },
    });
  });

  it("drops a deleted node or a disconnected wire", () => {
    const without = graphOf({ "/f": node("filter") });
    expect(followSelection({ node: "/src", wire: null }, [], without)).toEqual(EMPTY_SELECTION);
    expect(followSelection({ node: null, wire: { node: "/f", input: 0 } }, [], without)).toEqual(EMPTY_SELECTION);
  });

  it("clears on graph:replaced", () => {
    expect(followSelection({ node: "/src", wire: null }, [{ type: "graph:replaced" }], graph)).toEqual(EMPTY_SELECTION);
  });
});

import { validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxRect, boxSelection, nodesTouching } from "./box-select.js";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { EMPTY_SELECTION, scene } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, types } from "./test/fixtures.js";
import { initialView } from "./view.js";

describe("boxRect", () => {
  it("spans two corners in either order", () => {
    expect(boxRect({ x: 10, y: 50 }, { x: -5, y: 20 })).toEqual({ x: -5, y: 20, width: 15, height: 30 });
  });
});

describe("nodesTouching", () => {
  const graph = graphOf({ "/a": node("source"), "/b": node("source") });
  const drawn = scene({
    graph,
    types,
    layout: { "/a": { x: 0, y: 0 }, "/b": { x: 300, y: 0 } },
    view: initialView(),
    selection: EMPTY_SELECTION,
    problems: validate(graph, types),
  });

  it("takes nodes the box overlaps or only touches at an edge", () => {
    expect(nodesTouching(drawn, { x: 100, y: 10, width: 10, height: 5 })).toEqual(["/a"]);
    expect(nodesTouching(drawn, { x: NODE_WIDTH, y: NODE_HEIGHT, width: 150, height: 10 })).toEqual(["/a", "/b"]);
    expect(nodesTouching(drawn, { x: 160, y: 0, width: 100, height: 100 })).toEqual([]);
  });
});

describe("boxSelection", () => {
  const base = selectNodes(["/a", "/b"], "/a");

  it("replaces, adds or removes", () => {
    expect(boxSelection(base, ["/b", "/c"], "replace")).toEqual({ nodes: ["/b", "/c"], current: "/c", wire: null });
    expect(boxSelection(base, ["/c"], "add")).toEqual({ nodes: ["/a", "/b", "/c"], current: "/a", wire: null });
    expect(boxSelection(base, ["/a"], "remove")).toEqual(selectNode("/b"));
  });

  it("clears on a plain box over nothing, and leaves a wire alone when adding nothing", () => {
    expect(boxSelection(base, [], "replace")).toEqual(EMPTY_SELECTION);
    const onWire = selectWire({ node: "/b", input: 0 });
    expect(boxSelection(onWire, [], "add")).toBe(onWire);
    expect(boxSelection(onWire, [], "remove")).toBe(onWire);
  });
});

import { validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene } from "./scene.js";
import { CULL_MARGIN, curveBounds, rectsMeet, visibleArea, visibleItems } from "./scene-cull.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

describe("visibleArea", () => {
  it("maps the viewport and its margin into network space", () => {
    const view = { ...initialView(), x: 100, y: 50, scale: 2 };
    expect(visibleArea(view, { width: 800, height: 600 })).toEqual({
      x: (-CULL_MARGIN - 100) / 2,
      y: (-CULL_MARGIN - 50) / 2,
      width: (800 + 2 * CULL_MARGIN) / 2,
      height: (600 + 2 * CULL_MARGIN) / 2,
    });
  });
});

describe("visibleItems", () => {
  // Three nodes in a column, far apart: a → b → c.
  const graph = graphOf(
    { "/a": node("source"), "/b": node("filter"), "/c": node("filter") },
    [wire("/a", "/b"), wire("/b", "/c")],
  );
  const layout: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 2000 }, "/c": { x: 0, y: 4000 } };
  const drawn = scene({ graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(graph, types) });

  it("keeps the nodes in view and the wires that reach into it, in scene order", () => {
    const shown = visibleItems(drawn.nodes, drawn.wires, { x: -100, y: 1900, width: 400, height: 300 });
    expect(shown.nodes.map((each) => each.path)).toEqual(["/b"]);
    expect(shown.wires.map((each) => each.to.node).sort()).toEqual(["/b", "/c"]);
  });

  it("keeps a wire that crosses the view with both ends outside it", () => {
    const shown = visibleItems(drawn.nodes, drawn.wires, { x: -100, y: 1000, width: 400, height: 300 });
    expect(shown.nodes).toEqual([]);
    expect(shown.wires.map((each) => each.to.node)).toEqual(["/b"]);
  });

  it("keeps nothing when the view is empty space", () => {
    const shown = visibleItems(drawn.nodes, drawn.wires, { x: 5000, y: 0, width: 400, height: 300 });
    expect(shown).toEqual({ nodes: [], wires: [] });
  });
});

describe("geometry", () => {
  it("bounds a curve by its four points", () => {
    const curve = { start: { x: 10, y: 0 }, control1: { x: 10, y: 50 }, control2: { x: -20, y: 40 }, end: { x: -20, y: 90 } };
    expect(curveBounds(curve)).toEqual({ x: -20, y: 0, width: 30, height: 90 });
  });

  it("counts touching rectangles as meeting", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsMeet(a, { x: 10, y: 10, width: 5, height: 5 })).toBe(true);
    expect(rectsMeet(a, { x: 10.5, y: 0, width: 5, height: 5 })).toBe(false);
  });
});

import { validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { drawRuns } from "./draw-runs.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type SceneNode } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

function nodesOf(graph: Graph, layout: Layout): readonly SceneNode[] {
  return scene({ graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(graph, types) }).nodes;
}

function paths(runs: readonly (readonly SceneNode[])[]): string[][] {
  return runs.map((run) => run.map((each) => each.path));
}

describe("drawRuns", () => {
  const graph = graphOf({ "/a": node("source"), "/b": node("filter"), "/c": node("filter") }, [wire("/a", "/b"), wire("/b", "/c")]);

  it("keeps nodes that do not overlap in one run, wired ones a row apart included", () => {
    const layout: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 70 }, "/c": { x: 300, y: 70 } };
    expect(paths(drawRuns(nodesOf(graph, layout)))).toEqual([["/a", "/b", "/c"]]);
  });

  it("starts a new run at a node overlapping one already in the run, in scene order", () => {
    const layout: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 60, y: 20 }, "/c": { x: 600, y: 0 } };
    expect(paths(drawRuns(nodesOf(graph, layout)))).toEqual([["/a"], ["/b", "/c"]]);
  });

  it("counts a port reaching past the box as overlap", () => {
    // /b's input port sits on its top edge, 5 units into /a's bottom edge's reach.
    const layout: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 34 }, "/c": { x: 600, y: 0 } };
    expect(drawRuns(nodesOf(graph, layout))).toHaveLength(2);
  });

  it("gives no runs for no nodes", () => {
    expect(drawRuns([])).toEqual([]);
  });
});

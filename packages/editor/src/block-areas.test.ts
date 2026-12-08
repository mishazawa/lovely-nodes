import { validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { BLOCK_PADDING, convexHull } from "./block-areas.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { scene, type SceneInput } from "./scene.js";
import { BEGIN, blockGraph, blockNode, blockTypes as types, END, META } from "./test/block-fixtures.js";

/** Each node of `blockGraph()` one row lower than the last, `other` off to the right. */
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/begin1": { x: 0, y: 60 },
  "/blur1": { x: 0, y: 120 },
  "/end1": { x: 0, y: 180 },
  "/out": { x: 0, y: 240 },
  "/other": { x: 400, y: 0 },
};

function input(graph: Graph, positions: Layout = layout, extra: Partial<SceneInput> = {}): SceneInput {
  return {
    graph,
    types,
    layout: positions,
    view: { network: "/", x: 0, y: 0, scale: 1 },
    selection: { nodes: [], current: null, wire: null },
    problems: [],
    ...extra,
  };
}

function inside(point: Point, outline: readonly Point[]): boolean {
  // A convex polygon holds the point when it is on the same side of every edge.
  let sign = 0;
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    if (a === undefined || b === undefined) return false;
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (cross === 0) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}

describe("convexHull", () => {
  it("keeps the corners and drops the points inside and on the edges", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
      { x: 5, y: 0 },
    ];
    const hull = convexHull(square);
    expect(hull).toHaveLength(4);
    expect(new Set(hull.map((point) => `${point.x},${point.y}`))).toEqual(new Set(["0,0", "10,0", "10,10", "0,10"]));
  });

  it("returns one or two points as they are", () => {
    expect(convexHull([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
    expect(convexHull([])).toEqual([]);
  });
});

describe("block areas in the scene (ADR 0030)", () => {
  it("draws one area around the begin, body and end, grown by the padding, and none around other nodes", () => {
    const built = scene(input(blockGraph()));
    expect(built.blocks).toHaveLength(1);
    const area = built.blocks[0];
    if (area === undefined) throw new Error("no block area");
    expect(area.end).toBe("/end1");
    expect(area.bounds).toEqual({
      x: -BLOCK_PADDING,
      y: 60 - BLOCK_PADDING,
      width: NODE_WIDTH + 2 * BLOCK_PADDING,
      height: 120 + NODE_HEIGHT + 2 * BLOCK_PADDING,
    });
    for (const path of ["/begin1", "/blur1", "/end1"]) {
      const box = built.nodes.find((node) => node.path === path)?.box;
      if (box === undefined) throw new Error(`no ${path}`);
      expect(inside({ x: box.x, y: box.y }, area.outline)).toBe(true);
      expect(inside({ x: box.x + box.width, y: box.y + box.height }, area.outline)).toBe(true);
    }
    expect(inside({ x: 10, y: 10 }, area.outline)).toBe(false);
    // Never a hit region.
    expect(built.hits.some((hit) => (hit.kind as string) === "block")).toBe(false);
  });

  it("takes in a meta with no wires, beside the begin, and marks no problem on it", () => {
    const graph = blockGraph();
    const unwired: Graph = { ...graph, nodes: { ...graph.nodes, "/meta1": blockNode(META, { block: "../end1" }) } };
    const built = scene(input(unwired, { ...layout, "/meta1": { x: 200, y: 60 } }));
    const area = built.blocks[0];
    if (area === undefined) throw new Error("no block area");
    expect(area.bounds.width).toBe(200 + NODE_WIDTH + 2 * BLOCK_PADDING);
    expect(validate(unwired, types)).toEqual([]);
  });

  it("takes its end's colour, or none for --ln-block (ADR 0033)", () => {
    expect(scene(input(blockGraph())).blocks[0]?.colour).toBeNull();
    const coloured = scene(input(blockGraph(), layout, { appearance: { "/end1": { colour: "#2f6b55" }, "/begin1": { colour: "#7a3b3b" } } }));
    expect(coloured.blocks[0]?.colour).toBe("#2f6b55");
  });

  it("is empty without blocks, and for an end no begin names", () => {
    const graph = blockGraph();
    expect(scene(input({ ...graph, nodes: { ...graph.nodes, "/begin1": blockNode(BEGIN, { block: "" }) } })).blocks).toEqual([]);
  });

  it("gives nested and parallel blocks their own, overlapping areas", () => {
    const graph = blockGraph();
    const wire = (from: string, to: string) => ({ from: { node: from, output: 0 }, to: { node: to, input: 0 } });
    // An inner block inside the body: begin1 → inbegin → blur1 → inend → end1.
    const nested: Graph = {
      nodes: {
        ...graph.nodes,
        "/inbegin": blockNode(BEGIN, { block: "../inend" }),
        "/inend": blockNode(END),
      },
      wires: [
        wire("/src", "/begin1"),
        wire("/inbegin", "/blur1"),
        wire("/inend", "/end1"),
        wire("/begin1", "/inbegin"),
        wire("/blur1", "/inend"),
        wire("/end1", "/out"),
      ].sort((a, b) => (a.to.node < b.to.node ? -1 : a.to.node > b.to.node ? 1 : 0)),
    };
    const positions = { ...layout, "/inbegin": { x: 40, y: 90 }, "/inend": { x: 40, y: 150 } };
    const areas = scene(input(nested, positions)).blocks;
    expect(areas.map((area) => area.end).sort()).toEqual(["/end1", "/inend"]);
    const outer = areas.find((area) => area.end === "/end1");
    const inner = areas.find((area) => area.end === "/inend");
    if (outer === undefined || inner === undefined) throw new Error("missing an area");
    for (const corner of inner.outline) expect(inside(corner, outer.outline) || outer.outline.includes(corner)).toBe(true);
  });

  it("leaves out members without a position and blocks with none drawn", () => {
    const { "/blur1": _blur, ...fewer } = layout;
    const area = scene(input(blockGraph(), fewer)).blocks[0];
    expect(area?.bounds.height).toBe(120 + NODE_HEIGHT + 2 * BLOCK_PADDING);
    const { "/begin1": _begin, "/end1": _end, ...none } = fewer;
    expect(scene(input(blockGraph(), none)).blocks).toEqual([]);
  });

  it("is the same built from the previous scene as from scratch", () => {
    const first = scene(input(blockGraph()));
    const moved = { ...layout, "/blur1": { x: 60, y: 120 } };
    const next = input(blockGraph(), moved);
    expect(scene(next, { input: input(blockGraph()), scene: first })).toEqual(scene(next));
    expect(scene(next).blocks[0]?.bounds.width).toBe(60 + NODE_WIDTH + 2 * BLOCK_PADDING);
  });
});


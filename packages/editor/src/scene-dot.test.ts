import { DOT_TYPE, validate, type GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { DOT_RADIUS, NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import { EMPTY_SELECTION, scene, type SceneInput } from "./scene.js";
import { selectNode } from "./selection.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnetTypes as types } from "./test/subnet-fixtures.js";
import { tabMenuItems } from "./tab-search.js";
import { initialView } from "./view.js";

const dot: GraphNode = { type: DOT_TYPE, parms: {}, flags: {} };

function input(overrides: Partial<SceneInput> & Pick<SceneInput, "graph" | "layout">): SceneInput {
  return { types, view: initialView(), selection: EMPTY_SELECTION, problems: validate(overrides.graph, types), ...overrides };
}

// src → dot1 → f, and dot1 → g: one source fanning out from the dot.
const fanOut = graphOf(
  { "/src": node("source"), "/dot1": dot, "/f": node("filter", { display: true }), "/g": node("filter") },
  [wire("/src", "/dot1"), wire("/dot1", "/f"), wire("/dot1", "/g")],
);
const fanOutLayout = {
  "/src": { x: 0, y: 0 },
  "/dot1": { x: 0, y: 100 },
  "/f": { x: -100, y: 200 },
  "/g": { x: 100, y: 200 },
};

describe("scene: dots", () => {
  it("draws a dot as a small circle centred where a node box would be", () => {
    const result = scene(input({ graph: fanOut, layout: fanOutLayout }));
    const drawn = result.nodes.find((candidate) => candidate.path === "/dot1");
    const centre = { x: NODE_WIDTH / 2, y: 100 + NODE_HEIGHT / 2 };
    expect(drawn?.shape).toBe("dot");
    expect(drawn?.box).toEqual({ x: centre.x - DOT_RADIUS, y: centre.y - DOT_RADIUS, width: 2 * DOT_RADIUS, height: 2 * DOT_RADIUS });
    expect(drawn?.inputs.map((port) => [port.x, port.y, port.connected])).toEqual([[centre.x, centre.y - DOT_RADIUS, true]]);
    expect(drawn?.outputs.map((port) => [port.x, port.y, port.connected])).toEqual([[centre.x, centre.y + DOT_RADIUS, true]]);
    expect(drawn?.multiInput).toBeNull();
    expect(result.nodes.filter((candidate) => candidate.path !== "/dot1").every((candidate) => candidate.shape === "box")).toBe(true);
  });

  it("runs wires into the dot's top and out of its bottom, one per consumer", () => {
    const result = scene(input({ graph: fanOut, layout: fanOutLayout }));
    const bottom = { x: NODE_WIDTH / 2, y: 100 + NODE_HEIGHT / 2 + DOT_RADIUS };
    const out = result.wires.filter((candidate) => candidate.from.node === "/dot1");
    expect(out.map((candidate) => [candidate.to.node, candidate.start])).toEqual([
      ["/f", bottom],
      ["/g", bottom],
    ]);
    const into = result.wires.find((candidate) => candidate.to.node === "/dot1");
    expect(into?.end).toEqual({ x: NODE_WIDTH / 2, y: 100 + NODE_HEIGHT / 2 - DOT_RADIUS });
  });

  it("has no flag hit regions, so a click on it hits the dot itself or a port", () => {
    const result = scene(input({ graph: fanOut, layout: fanOutLayout }));
    expect(result.hits.some((hit) => hit.kind === "flag" && hit.path === "/dot1")).toBe(false);
    const hit = hitTest(result, { x: NODE_WIDTH / 2 + DOT_RADIUS - 1, y: 100 + NODE_HEIGHT / 2 });
    expect(hit).toEqual(expect.objectContaining({ kind: "node", path: "/dot1" }));
  });

  it("can be selected and keeps the consumer's problem off the dot", () => {
    const graph = graphOf({ "/dot1": dot, "/f": node("filter", { display: true }) }, [wire("/dot1", "/f")]);
    const layout = { "/dot1": { x: 0, y: 0 }, "/f": { x: 0, y: 100 } };
    const result = scene(input({ graph, layout, selection: selectNode("/dot1") }));
    const drawn = result.nodes.find((candidate) => candidate.path === "/dot1");
    expect(drawn?.selected).toBe(true);
    expect(drawn?.problems).toEqual([]);
    expect(result.nodes.find((candidate) => candidate.path === "/f")?.problems).toEqual([{ type: "empty-input", path: "/f", input: 0 }]);
  });
});

describe("Tab menu: dots", () => {
  it("offers the dot when core's types are registered", () => {
    expect(tabMenuItems(types, "dot")[0]).toEqual({ kind: "type", nodeType: DOT_TYPE, label: "Dot", name: "dot" });
  });

  it("offers the dot whatever output type the selection filters by, since it accepts `*`", () => {
    const items = tabMenuItems(types, "", { outputType: "audio", showAll: false });
    expect(items.map((item) => (item.kind === "type" ? item.nodeType : null))).toContain(DOT_TYPE);
  });
});

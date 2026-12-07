import { applyCommand, validate, type Command, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes, toggleCollapsed } from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type SceneInput } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, subnet, subnetInput, subnetOutput, subnetTypes, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/* /src → /f → /g, /m merges /f and /src; /a is an audio source feeding nothing. */
const graph = graphOf(
  {
    "/src": node("source"),
    "/f": node("filter"),
    "/g": node("filter", { display: true }),
    "/m": node("merge"),
    "/a": node("audio"),
  },
  [wire("/src", "/f"), wire("/f", "/g"), wire("/f", "/m", 0), wire("/src", "/m", 1)],
);
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/f": { x: 0, y: 100 },
  "/g": { x: 0, y: 200 },
  "/m": { x: 200, y: 200 },
  "/a": { x: 400, y: 0 },
};

function input(overrides: Partial<SceneInput> = {}): SceneInput {
  const g = overrides.graph ?? graph;
  const t = overrides.types ?? types;
  return { graph: g, types: t, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(g, t), ...overrides };
}

function edited(base: Graph, command: Command, registry: NodeTypeRegistry = types): Graph {
  const result = applyCommand(base, command, registry);
  if (!result.ok) throw new Error(`command refused: ${result.error.type}`);
  return result.graph;
}

/** Builds `after` from scratch and from the scene of `before`; the two must be equal. */
function expectSameAsFromScratch(before: SceneInput, after: SceneInput): void {
  const previous = { input: before, scene: scene(before) };
  expect(scene(after, previous)).toEqual(scene(after));
}

describe("scene with a previous scene", () => {
  it("equals the scene from scratch after a node moves, and reuses the nodes that did not", () => {
    const before = input();
    const after = input({ layout: { ...layout, "/f": { x: 30, y: 120 } } });
    expectSameAsFromScratch(before, after);
    const first = scene(before);
    const second = scene(after, { input: before, scene: first });
    const byPath = (s: typeof first, path: string) => s.nodes.find((n) => n.path === path);
    expect(byPath(second, "/a")).toBe(byPath(first, "/a"));
    expect(byPath(second, "/g")).toBe(byPath(first, "/g"));
    expect(byPath(second, "/f")).not.toBe(byPath(first, "/f"));
    // The wire between two unmoved nodes keeps its hit-region points.
    const pointsInto = (s: typeof first, node: string, index: number) =>
      s.hits.find((hit) => hit.kind === "wire" && hit.to.node === node && hit.to.input === index);
    const before1 = pointsInto(first, "/m", 1);
    const after1 = pointsInto(second, "/m", 1);
    expect(after1?.kind === "wire" && before1?.kind === "wire" && after1.points === before1.points).toBe(true);
  });

  it("equals the scene from scratch after selection changes", () => {
    const before = input();
    expectSameAsFromScratch(before, input({ selection: selectNode("/f") }));
    expectSameAsFromScratch(input({ selection: selectNode("/f") }), input({ selection: selectNodes(["/f", "/g"]) }));
    expectSameAsFromScratch(before, input({ selection: selectWire({ node: "/m", input: 1 }) }));
  });

  it("equals the scene from scratch after a rename", () => {
    const renamed = edited(graph, { type: "node/rename", path: "/src", name: "clip" });
    const { "/src": position, ...rest } = layout;
    expectSameAsFromScratch(input(), input({ graph: renamed, layout: { ...rest, "/clip": position ?? { x: 0, y: 0 } }, problems: validate(renamed, types) }));
  });

  it("equals the scene from scratch after wires are added, removed and reordered", () => {
    const connected = edited(graph, { type: "wire/connect", from: { node: "/g", output: 0 }, to: { node: "/m", input: 2 } });
    expectSameAsFromScratch(input(), input({ graph: connected }));
    const disconnected = edited(graph, { type: "wire/disconnect", to: { node: "/m", input: 0 } });
    expectSameAsFromScratch(input(), input({ graph: disconnected }));
    const reordered = edited(graph, { type: "wire/reorder", node: "/m", from: 0, to: 1 });
    expectSameAsFromScratch(input(), input({ graph: reordered }));
  });

  it("equals the scene from scratch after a flag, a parm-free node and a delete", () => {
    expectSameAsFromScratch(input(), input({ graph: edited(graph, { type: "flag/set", path: "/f", flag: "bypass", value: true }) }));
    expectSameAsFromScratch(input(), input({ graph: edited(graph, { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "h" }), layout: { ...layout, "/h": { x: 600, y: 0 } } }));
    expectSameAsFromScratch(input(), input({ graph: edited(graph, { type: "node/delete", path: "/f" }) }));
  });

  it("equals the scene from scratch when a box collapses and expands", () => {
    const open = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/src", "/f"], layout, { x: 0, y: 0 }).data;
    const collapsed = toggleCollapsed(open, "/", { type: "box", id: "box1" });
    expectSameAsFromScratch(input({ boxes: open }), input({ boxes: collapsed }));
    expectSameAsFromScratch(input({ boxes: collapsed }), input({ boxes: open }));
  });

  it("equals the scene from scratch when problems change without the graph", () => {
    expectSameAsFromScratch(input({ problems: [] }), input());
    expectSameAsFromScratch(input(), input({ problems: [] }));
  });

  it("equals the scene from scratch with drags drawn and in another network", () => {
    const draft = { from: { node: "/f", output: 0 }, detach: { node: "/g", input: 0 }, pointer: { x: 50, y: 300 } };
    expectSameAsFromScratch(input(), input({ wireDraft: draft }));
    expectSameAsFromScratch(input({ wireDraft: draft }), input());
    expectSameAsFromScratch(input(), input({ insertTarget: { wire: { node: "/g", input: 0 }, accepted: true } }));
    expectSameAsFromScratch(input(), input({ knife: { stroke: [{ x: 0, y: 150 }, { x: 300, y: 150 }], cut: [{ node: "/g", input: 0 }] } }));
  });

  it("names the new outer source of a subnet input after a wire changes outside the subnet", () => {
    const nested = graphOf(
      {
        "/s1": node("source"),
        "/s2": node("source"),
        "/net": subnet(),
        "/net/in1": subnetInput(1),
        "/net/out1": subnetOutput(1),
        "/net/f": node("filter", { display: true }),
      },
      [wire("/s1", "/net"), wire("/net/in1", "/net/f"), wire("/net/f", "/net/out1")],
    );
    const inner: Layout = { "/net/in1": { x: 0, y: 0 }, "/net/f": { x: 0, y: 100 }, "/net/out1": { x: 0, y: 200 } };
    const view = { ...initialView(), network: "/net" };
    const rewired = edited(nested, { type: "wire/connect", from: { node: "/s2", output: 0 }, to: { node: "/net", input: 0 } }, subnetTypes);
    const before = input({ graph: nested, types: subnetTypes, layout: inner, view });
    const after = input({ graph: rewired, types: subnetTypes, layout: inner, view });
    expectSameAsFromScratch(before, after);
    const caption = scene(after, { input: before, scene: scene(before) }).nodes.find((n) => n.path === "/net/in1")?.caption;
    expect(caption).toBe("input 1 ← s2");
  });
});

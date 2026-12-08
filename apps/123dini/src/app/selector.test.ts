// Selectors: which node Enter picks for, what the picking starts from, and what Enter
// and Esc do to the graph.
import { applyTransaction, displayHolder, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { EMPTY_COOK_CACHE } from "../cook/index.js";
import { quadFixture } from "../geometry/index.js";
import { cookDisplay } from "./cookDisplay.js";
import { INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import { selectionNode } from "./selectionNode.js";
import { acceptSelector, cancelMadeNode, selectorStart, selectorTarget } from "./selector.js";

function apply(graph: Graph, commands: Parameters<typeof applyTransaction>[1]): Graph {
  const applied = applyTransaction(graph, commands, nodeTypes);
  if (!applied.ok) throw new Error(JSON.stringify(applied.error));
  return applied.graph;
}

/** The initial graph with a Transform after its display node, holding `parms`. */
function withTransform(parms: Record<string, string>): Graph {
  const graph = initialGraph(nodeTypes);
  return apply(graph, [
    { type: "node/create", nodeType: "sop::xform::v1", parent: "/", name: "xform1", parms },
    { type: "wire/connect", from: { node: INITIAL_WRANGLE, output: 0 }, to: { node: "/xform1", input: 0 } },
  ]);
}

describe("selectorTarget", () => {
  it("is the current node of the network when it has a selector and an input", () => {
    const graph = withTransform({ group: "" });
    const target = selectorTarget(graph, "/", "/xform1", INITIAL_WRANGLE);
    expect(target).toMatchObject({ path: "/xform1", input: INITIAL_WRANGLE, selector: { parm: "group", typeParm: "grouptype" } });
  });

  it("falls back to the display node and is undefined for a node without a selector", () => {
    const graph = withTransform({ group: "" });
    expect(selectorTarget(graph, "/", null, INITIAL_WRANGLE)).toBeUndefined();
    expect(selectorTarget(graph, "/", null, "/xform1")?.path).toBe("/xform1");
  });
});

describe("selectorStart and acceptSelector", () => {
  it("starts from what the pattern picks and writes the picks back with their Group Type", () => {
    const graph = withTransform({ group: "1-2", grouptype: "points" });
    const target = selectorTarget(graph, "/", "/xform1", undefined)!;
    const start = selectorStart(graph, target, quadFixture());
    expect(start.selection).toEqual({ type: "point", elements: [1, 2] });
    expect(start.types).toEqual(["primitive", "point", "edge"]);
    const accepted = apply(graph, acceptSelector(graph, target, { type: "edge", elements: [0], pairs: [0, 1] }));
    expect(accepted.nodes["/xform1"]?.parms).toMatchObject({ group: "p0-1", grouptype: "edges" });
  });

  it("sets nothing when nothing changes", () => {
    const graph = withTransform({ group: "1-2", grouptype: "points" });
    const target = selectorTarget(graph, "/", "/xform1", undefined)!;
    expect(acceptSelector(graph, target, { type: "point", elements: [1, 2] })).toEqual([]);
  });
});

describe("cancelMadeNode", () => {
  it("removes the node G made and gives the display flag back", () => {
    const graph = initialGraph(nodeTypes);
    const made = selectionNode(graph, "/", INITIAL_WRANGLE, "group", { type: "point", elements: [4] });
    const withGroup = apply(graph, made.commands);
    expect(selectorTarget(withGroup, "/", made.path, undefined)?.selector.parm).toBe("basegroup");
    const cancelled = apply(withGroup, cancelMadeNode(made.path, INITIAL_WRANGLE));
    expect(cancelled.nodes[made.path]).toBeUndefined();
    expect(displayHolder(cancelled, "/")).toBe(INITIAL_WRANGLE);
    expect(cookDisplay(cancelled, "/", EMPTY_COOK_CACHE).geometry?.points.groups.has("group1")).toBe(false);
  });
});

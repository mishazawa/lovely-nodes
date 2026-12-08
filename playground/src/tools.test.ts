import { blocksOf, createStore, validate, type Graph } from "@lovely-nodes/core";
import { createEditorStore } from "@lovely-nodes/editor";
import { describe, expect, it } from "vitest";
import { playgroundTools } from "./tools.js";
import { playgroundTypes as types } from "./types.js";

function pasteTool(graph: Graph): Graph {
  const tool = playgroundTools[0];
  if (tool === undefined) throw new Error("no tool");
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types, tools: playgroundTools });
  expect(editorStore.dispatch({ type: "fragment/paste", fragment: tool.fragment, at: { x: 0, y: 0 } }).ok).toBe(true);
  return store.getGraph();
}

describe("the For Loop tool (ADR 0030)", () => {
  it("pastes a linked ffmpeg block, its begin following its end's new name", () => {
    const once = pasteTool({ nodes: {}, wires: [] });
    expect(blocksOf(once, "/", types)).toEqual([{ end: "/block_end1", begin: "/block_begin1", metas: [], body: [] }]);
    const twice = pasteTool(once);
    expect(blocksOf(twice, "/", types).map((block) => [block.begin, block.end])).toEqual([
      ["/block_begin1", "/block_end1"],
      ["/block_begin2", "/block_end2"],
    ]);
  });
});

describe("the SOP Demo tool", () => {
  it("pastes a valid network of the demo nodes, parms filled from their defaults", () => {
    const tool = playgroundTools.find((candidate) => candidate.name === "sopdemo");
    if (tool === undefined) throw new Error("no SOP Demo tool");
    const store = createStore({ graph: { nodes: {}, wires: [] }, types });
    const editorStore = createEditorStore({ store, types, tools: playgroundTools });
    expect(editorStore.dispatch({ type: "fragment/paste", fragment: tool.fragment, at: { x: 0, y: 0 } }).ok).toBe(true);
    const graph = store.getGraph();
    expect(Object.keys(graph.nodes).sort()).toEqual(["/OUT", "/copy1", "/merge1", "/merge_in", "/mountain1", "/remap1", "/rock"]);
    expect(validate(graph, types)).toEqual([]);
    expect(graph.nodes["/mountain1"]?.parms).toMatchObject({ height: 1, octaves: 3, lowr: 0.1 });
    expect(graph.nodes["/remap1"]?.parms).toMatchObject({ remap: 3, remap2pos: 0.4, remap2value: 0.15, colormap: 4, colormap2cg: 0.6, colormap3interp: "constant" });
  });
});

import { blocksOf, createStore, type Graph } from "@lovely-nodes/core";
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

describe("the For Loop tool (ADR 0029)", () => {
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

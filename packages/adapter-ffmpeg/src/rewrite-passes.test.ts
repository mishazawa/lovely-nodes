import { emptyGraph, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { applyRewritePasses, ffmpegRewritePasses, type RewritePass } from "./rewrite-passes.js";
import { ffmpegTypes } from "./node-types.js";

describe("applyRewritePasses", () => {
  it("returns the graph unchanged with no passes", () => {
    const graph = emptyGraph();
    expect(applyRewritePasses(graph, ffmpegTypes, [])).toBe(graph);
  });

  it("runs the passes in order, each on the previous result", () => {
    const addNode =
      (path: string): RewritePass =>
      (graph: Graph) => ({ ...graph, nodes: { ...graph.nodes, [path]: { type: `seen-${Object.keys(graph.nodes).length}`, parms: {}, flags: {} } } });
    const result = applyRewritePasses(emptyGraph(), ffmpegTypes, [addNode("/a"), addNode("/b")]);
    expect(result.nodes["/a"]?.type).toBe("seen-0");
    expect(result.nodes["/b"]?.type).toBe("seen-1");
  });

  it("has no ffmpeg passes in stage 1", () => {
    expect(ffmpegRewritePasses).toEqual([]);
  });
});

import type { Graph, GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { upstreamSubgraph } from "./upstream-subgraph.js";

const flip: GraphNode = { type: "ffmpeg::hflip::v1", parms: {}, flags: {} };
const source: GraphNode = { type: "ffmpeg::testsrc::v1", parms: {}, flags: {} };

describe("upstreamSubgraph", () => {
  it("keeps the target and everything upstream, dropping other branches", () => {
    const graph: Graph = {
      nodes: { "/src": source, "/a": flip, "/b": flip, "/other": flip },
      wires: [
        { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
        { from: { node: "/src", output: 0 }, to: { node: "/other", input: 0 } },
      ],
    };
    const result = upstreamSubgraph(graph, "/b");
    expect(result).toEqual({
      ok: true,
      graph: {
        nodes: { "/src": source, "/a": flip, "/b": flip },
        wires: [
          { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
          { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
        ],
      },
    });
  });

  it("keeps bypassed nodes on the way", () => {
    const bypassed: GraphNode = { ...flip, flags: { bypass: true } };
    const graph: Graph = {
      nodes: { "/src": source, "/a": bypassed, "/b": flip },
      wires: [
        { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
      ],
    };
    const result = upstreamSubgraph(graph, "/b");
    expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual(["/a", "/b", "/src"]);
  });

  it("does not mutate its input", () => {
    const graph: Graph = { nodes: { "/a": flip }, wires: [] };
    const result = upstreamSubgraph(graph, "/a");
    expect(result.ok && result.graph).not.toBe(graph);
    expect(graph).toEqual({ nodes: { "/a": flip }, wires: [] });
  });

  it("reports a loop", () => {
    const graph: Graph = {
      nodes: { "/a": flip, "/b": flip },
      wires: [
        { from: { node: "/b", output: 0 }, to: { node: "/a", input: 0 } },
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
      ],
    };
    expect(upstreamSubgraph(graph, "/b")).toEqual({ ok: false, loop: "/b" });
  });
});

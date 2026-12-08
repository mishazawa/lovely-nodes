import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, type Graph, type GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegTypes } from "./node-types.js";
import { create, wire } from "./test/build-graph.js";
import { loopGraph } from "./test/block-graphs.js";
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

  describe("across subnets", () => {
    const subnet = (outputs = 1): GraphNode => ({ type: SUBNET_TYPE, parms: { outputs }, flags: {} });
    const subnetInput = (input: number): GraphNode => ({ type: SUBNET_INPUT_TYPE, parms: { input }, flags: {} });
    const subnetOutput = (output: number): GraphNode => ({ type: SUBNET_OUTPUT_TYPE, parms: { output }, flags: {} });
    const w = (from: string, to: string, input = 0, output = 0) => ({ from: { node: from, output }, to: { node: to, input } });

    it("takes the inside feeding the subnet output read, and what feeds the subnet inputs read inside", () => {
      // src → sub[in1 → a → out1; in2 → x → out2]; other → sub input 2; b reads sub output 1 only.
      const graph: Graph = {
        nodes: {
          "/b": flip,
          "/other": source,
          "/src": source,
          "/sub": subnet(2),
          "/sub/a": flip,
          "/sub/in1": subnetInput(1),
          "/sub/in2": subnetInput(2),
          "/sub/out1": subnetOutput(1),
          "/sub/out2": subnetOutput(2),
          "/sub/x": flip,
        },
        wires: [
          w("/sub", "/b"),
          w("/src", "/sub", 0),
          w("/other", "/sub", 1),
          w("/sub/in1", "/sub/a"),
          w("/sub/a", "/sub/out1"),
          w("/sub/x", "/sub/out2"),
          w("/sub/in2", "/sub/x"),
        ],
      };
      const result = upstreamSubgraph(graph, "/b");
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual(["/b", "/src", "/sub", "/sub/a", "/sub/in1", "/sub/out1"]);
      expect(result.ok && result.graph.wires).toEqual([w("/sub", "/b"), w("/src", "/sub", 0), w("/sub/in1", "/sub/a"), w("/sub/a", "/sub/out1")]);
    });

    it("takes the enclosing subnets of a nested target", () => {
      const graph: Graph = {
        nodes: { "/src": source, "/s": subnet(), "/s/t": subnet(), "/s/t/in1": subnetInput(1), "/s/t/a": flip, "/s/in1": subnetInput(1) },
        wires: [w("/src", "/s"), w("/s/in1", "/s/t"), w("/s/t/in1", "/s/t/a")],
      };
      const result = upstreamSubgraph(graph, "/s/t/a");
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual(["/s", "/s/in1", "/s/t", "/s/t/a", "/s/t/in1", "/src"]);
    });

    it("falls back to the inner display node for output 1", () => {
      const graph: Graph = {
        nodes: { "/sub": subnet(), "/sub/s": source, "/sub/a": { ...flip, flags: { display: true } }, "/b": flip },
        wires: [w("/sub", "/b"), w("/sub/s", "/sub/a")],
      };
      const result = upstreamSubgraph(graph, "/b");
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual(["/b", "/sub", "/sub/a", "/sub/s"]);
    });

    it("reports a loop through a subnet boundary", () => {
      // sub[in1 → a → out1]; sub's output feeds b, which feeds sub's input 1.
      const graph: Graph = {
        nodes: { "/b": flip, "/sub": subnet(), "/sub/in1": subnetInput(1), "/sub/a": flip, "/sub/out1": subnetOutput(1) },
        wires: [w("/sub", "/b"), w("/b", "/sub"), w("/sub/in1", "/sub/a"), w("/sub/a", "/sub/out1")],
      };
      expect(upstreamSubgraph(graph, "/b")).toEqual({ ok: false, loop: "/b" });
    });
  });

  describe("with node types, blocks are taken whole", () => {
    // testsrc1 → block_begin1 → hflip1 → vflip1 → block_end1, and hflip1 → scale1 outside.
    const tapped = (): Graph =>
      loopGraph(["ffmpeg::hflip::v1", "ffmpeg::vflip::v1"], 2, [create("ffmpeg::scale::v1"), wire("/hflip1", "/scale1")]);

    it("takes the end and the rest of the body for a tap from inside the block", () => {
      const result = upstreamSubgraph(tapped(), "/scale1", ffmpegTypes);
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual([
        "/block_begin1",
        "/block_end1",
        "/hflip1",
        "/scale1",
        "/testsrc1",
        "/vflip1",
      ]);
    });

    it("takes only what is upstream without node types", () => {
      const result = upstreamSubgraph(tapped(), "/scale1");
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual(["/block_begin1", "/hflip1", "/scale1", "/testsrc1"]);
    });

    it("takes every begin naming a taken end, with its upstream", () => {
      const graph = loopGraph(["ffmpeg::hflip::v1"], 2, [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::block_begin::v1", { block: "../block_end1" }),
        wire("/testsrc2", "/block_begin2"),
      ]);
      const result = upstreamSubgraph(graph, "/block_end1", ffmpegTypes);
      expect(result.ok && Object.keys(result.graph.nodes).sort()).toEqual([
        "/block_begin1",
        "/block_begin2",
        "/block_end1",
        "/hflip1",
        "/testsrc1",
        "/testsrc2",
      ]);
    });
  });
});

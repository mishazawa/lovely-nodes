import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { createBegin, createEnd, loopGraph } from "./test/block-graphs.js";
import { MAX_BLOCK_ITERATIONS, unrollBlocks } from "./unroll-blocks.js";

const HFLIP = "ffmpeg::hflip::v1";
const END_OUT = { node: "/block_end1", output: 0 };

/** Each wire as `from → to:input`, for compact assertions. */
function wiresOf(graph: Graph): string[] {
  return graph.wires.map((w) => `${w.from.node}:${String(w.from.output)} → ${w.to.node}:${String(w.to.input)}`);
}

function unrolled(graph: Graph, target = END_OUT) {
  const result = unrollBlocks(graph, ffmpegTypes, target);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result;
}

describe("unrollBlocks", () => {
  it("returns a graph with no block as the same object", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create(HFLIP), wire("/testsrc1", "/hflip1")]);
    const result = unrolled(graph, { node: "/hflip1", output: 0 });
    expect(result.graph).toBe(graph);
    expect(result.origins).toEqual({});
    expect(result.target).toEqual({ node: "/hflip1", output: 0 });
  });

  it("copies the body once per iteration in a chain, removing begin and end", () => {
    const result = unrolled(loopGraph([HFLIP], 3));
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/hflip1_i1", "/hflip1_i2", "/hflip1_i3", "/testsrc1"]);
    expect(wiresOf(result.graph)).toEqual([
      "/testsrc1:0 → /hflip1_i1:0",
      "/hflip1_i1:0 → /hflip1_i2:0",
      "/hflip1_i2:0 → /hflip1_i3:0",
    ]);
    expect(result.origins).toEqual({ "/hflip1_i1": "/hflip1", "/hflip1_i2": "/hflip1", "/hflip1_i3": "/hflip1" });
    expect(result.target).toEqual({ node: "/hflip1_i3", output: 0 });
  });

  it("keeps the order of a body of several nodes in every iteration", () => {
    const result = unrolled(loopGraph([HFLIP, ["ffmpeg::scale::v1", { w: "iw/2", h: "-2" }]], 2));
    expect(wiresOf(result.graph)).toEqual([
      "/testsrc1:0 → /hflip1_i1:0",
      "/scale1_i1:0 → /hflip1_i2:0",
      "/hflip1_i1:0 → /scale1_i1:0",
      "/hflip1_i2:0 → /scale1_i2:0",
    ]);
    expect(result.graph.nodes["/scale1_i2"]?.parms).toEqual({ w: "iw/2", h: "-2" });
    expect(result.target).toEqual({ node: "/scale1_i2", output: 0 });
  });

  it("with 0 iterations passes the begin's input through to the end's consumers", () => {
    const graph = loopGraph([HFLIP], 0, [create("ffmpeg::vflip::v1"), wire("/block_end1", "/vflip1")]);
    const result = unrolled(graph);
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/testsrc1", "/vflip1"]);
    expect(wiresOf(result.graph)).toEqual(["/testsrc1:0 → /vflip1:0"]);
    expect(result.target).toEqual({ node: "/testsrc1", output: 0 });
  });

  it("passes the input through a block with an empty body, whatever the iterations", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      createBegin("block_end1"),
      createEnd(4),
      wire("/testsrc1", "/block_begin1"),
      wire("/block_begin1", "/block_end1"),
    ]);
    const result = unrolled(graph);
    expect(Object.keys(result.graph.nodes)).toEqual(["/testsrc1"]);
    expect(result.target).toEqual({ node: "/testsrc1", output: 0 });
  });

  it("runs a block whose end is bypassed once", () => {
    const result = unrolled(loopGraph([HFLIP], 5, [bypass("/block_end1")]));
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/hflip1_i1", "/testsrc1"]);
  });

  it("feeds a tap from inside the body from the last iteration", () => {
    const graph = loopGraph([HFLIP, "ffmpeg::vflip::v1"], 2, [create("ffmpeg::scale::v1"), wire("/hflip1", "/scale1")]);
    const result = unrolled(graph, { node: "/scale1", output: 0 });
    expect(wiresOf(result.graph)).toContain("/hflip1_i2:0 → /scale1:0");
    expect(result.target).toEqual({ node: "/scale1", output: 0 });
  });

  it("compiles a target inside the body as its last copy", () => {
    const result = unrolled(loopGraph([HFLIP, "ffmpeg::vflip::v1"], 3), { node: "/hflip1", output: 0 });
    expect(result.target).toEqual({ node: "/hflip1_i3", output: 0 });
  });

  it("gives a read of the begin from outside the body the begin's input", () => {
    const graph = loopGraph([HFLIP], 2, [create("ffmpeg::vflip::v1"), wire("/block_begin1", "/vflip1")]);
    expect(wiresOf(unrolled(graph).graph)).toContain("/testsrc1:0 → /vflip1:0");
  });

  it("feeds every copy from a node outside the block wired into the body", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { size: "32x32" }),
      createBegin("block_end1"),
      create("ffmpeg::overlay::v1"),
      createEnd(2),
      wire("/testsrc1", "/block_begin1"),
      wire("/block_begin1", "/overlay1"),
      wire("/testsrc2", "/overlay1", 1),
      wire("/overlay1", "/block_end1"),
    ]);
    expect(wiresOf(unrolled(graph).graph)).toEqual([
      "/testsrc1:0 → /overlay1_i1:0",
      "/testsrc2:0 → /overlay1_i1:1",
      "/overlay1_i1:0 → /overlay1_i2:0",
      "/testsrc2:0 → /overlay1_i2:1",
    ]);
  });

  it("unrolls nested blocks inner first, the outer one copying the inner copies", () => {
    // testsrc1 → outer_begin → vflip1 → inner_begin → hflip1 → inner_end (2) → outer_end (2)
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      { type: "node/create", nodeType: "ffmpeg::block_begin::v1", parent: "/", name: "outer_begin", parms: { block: "../outer_end" } },
      { type: "node/create", nodeType: "ffmpeg::block_end::v1", parent: "/", name: "outer_end", parms: { iterations: 2 } },
      { type: "node/create", nodeType: "ffmpeg::block_begin::v1", parent: "/", name: "inner_begin", parms: { block: "../inner_end" } },
      { type: "node/create", nodeType: "ffmpeg::block_end::v1", parent: "/", name: "inner_end", parms: { iterations: 2 } },
      create("ffmpeg::vflip::v1"),
      create(HFLIP),
      wire("/testsrc1", "/outer_begin"),
      wire("/outer_begin", "/vflip1"),
      wire("/vflip1", "/inner_begin"),
      wire("/inner_begin", "/hflip1"),
      wire("/hflip1", "/inner_end"),
      wire("/inner_end", "/outer_end"),
      display("/outer_end"),
    ]);
    const result = unrolled(graph, { node: "/outer_end", output: 0 });
    expect(wiresOf(result.graph)).toEqual([
      "/vflip1_i1:0 → /hflip1_i1_i1:0",
      "/vflip1_i2:0 → /hflip1_i1_i2:0",
      "/hflip1_i1_i1:0 → /hflip1_i2_i1:0",
      "/hflip1_i1_i2:0 → /hflip1_i2_i2:0",
      "/testsrc1:0 → /vflip1_i1:0",
      "/hflip1_i2_i1:0 → /vflip1_i2:0",
    ]);
    expect(result.origins["/hflip1_i2_i1"]).toBe("/hflip1");
    expect(result.target).toEqual({ node: "/hflip1_i2_i2", output: 0 });
  });

  it("numbers a copy whose name a node outside the block already has", () => {
    const graph = loopGraph([HFLIP], 1, [{ type: "node/create", nodeType: HFLIP, parent: "/", name: "hflip1_i1" }]);
    expect(Object.keys(unrolled(graph).graph.nodes).sort()).toEqual(["/hflip1_i1", "/hflip1_i1_1", "/testsrc1"]);
  });

  it("reports a tap from the body of a block with 0 iterations", () => {
    const graph = loopGraph([HFLIP], 0, [create("ffmpeg::scale::v1"), wire("/hflip1", "/scale1")]);
    expect(unrollBlocks(graph, ffmpegTypes, { node: "/scale1", output: 0 })).toEqual({
      ok: false,
      problems: [{ type: "block-tap-without-iterations", path: "/hflip1", end: "/block_end1" }],
    });
  });

  it("reports a target inside the body of a block with 0 iterations", () => {
    expect(unrollBlocks(loopGraph([HFLIP], 0), ffmpegTypes, { node: "/hflip1", output: 0 })).toEqual({
      ok: false,
      problems: [{ type: "block-tap-without-iterations", path: "/hflip1", end: "/block_end1" }],
    });
  });

  it.each([[-1], [MAX_BLOCK_ITERATIONS + 1]])("reports iterations %j as block-iterations", (iterations) => {
    expect(unrollBlocks(loopGraph([HFLIP], iterations), ffmpegTypes, END_OUT)).toEqual({
      ok: false,
      problems: [{ type: "block-iterations", path: "/block_end1", parm: "iterations", value: iterations, max: MAX_BLOCK_ITERATIONS }],
    });
  });

  it("accepts the most iterations allowed", () => {
    const result = unrolled(loopGraph([HFLIP], MAX_BLOCK_ITERATIONS));
    expect(Object.keys(result.graph.nodes)).toHaveLength(MAX_BLOCK_ITERATIONS + 1);
    expect(result.target).toEqual({ node: `/hflip1_i${String(MAX_BLOCK_ITERATIONS)}`, output: 0 });
  });

  it("reports blocks that cross instead of nesting", () => {
    // a_begin → b_begin → a_end → b_end: each block holds a member of the other.
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      { type: "node/create", nodeType: "ffmpeg::block_begin::v1", parent: "/", name: "a_begin", parms: { block: "../a_end" } },
      { type: "node/create", nodeType: "ffmpeg::block_end::v1", parent: "/", name: "a_end", parms: { iterations: 2 } },
      { type: "node/create", nodeType: "ffmpeg::block_begin::v1", parent: "/", name: "b_begin", parms: { block: "../b_end" } },
      { type: "node/create", nodeType: "ffmpeg::block_end::v1", parent: "/", name: "b_end", parms: { iterations: 2 } },
      wire("/testsrc1", "/a_begin"),
      wire("/a_begin", "/b_begin"),
      wire("/b_begin", "/a_end"),
      wire("/a_end", "/b_end"),
    ]);
    expect(unrollBlocks(graph, ffmpegTypes, { node: "/b_end", output: 0 })).toEqual({
      ok: false,
      problems: [{ type: "blocks-overlap", path: "/a_end", other: "/b_begin" }],
    });
  });

  it("leaves its input unchanged", () => {
    const graph = loopGraph([HFLIP], 3);
    const before = structuredClone(graph);
    unrolled(graph);
    expect(graph).toEqual(before);
  });
});

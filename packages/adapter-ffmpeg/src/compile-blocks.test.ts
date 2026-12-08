import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { formatCommand } from "./format-command.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { createBegin, createEnd, loopGraph } from "./test/block-graphs.js";

const SOURCE = "testsrc2@testsrc1=size=320x240:rate=25:duration=1[testsrc1_o0]";
const HFLIP = "ffmpeg::hflip::v1";

function commandOf(graph: Graph, options: Parameters<typeof compile>[2] = {}): string {
  const result = compile(graph, ffmpegTypes, options);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return formatCommand(result.args);
}

describe("compile with blocks", () => {
  it("writes the body out once per iteration, named by iteration", () => {
    expect(commandOf(loopGraph([HFLIP], 3), { passes: false })).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]hflip@hflip1_i1[hflip1_i1_o0];` +
        "[hflip1_i1_o0]hflip@hflip1_i2[hflip1_i2_o0];[hflip1_i2_o0]hflip@hflip1_i3[hflip1_i3_o0]' -map '[hflip1_i3_o0]' -f null -",
    );
  });

  it("maps every copy back to the user's node in the source map", () => {
    const result = compile(loopGraph([HFLIP], 2), ffmpegTypes, { passes: false });
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.sourceMap["hflip@hflip1_i2"]).toMatchObject({ node: "/hflip1", inputs: [{ node: "/hflip1", output: 0 }] });
  });

  it("lets the rewrite passes fold the unrolled copies, naming the user's node once", () => {
    const result = compile(loopGraph([HFLIP], 3), ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]hflip@hflip1_i1_fused[hflip1_i1_fused_o0]' -map '[hflip1_i1_fused_o0]' -f null -`,
    );
    expect(result.sourceMap["hflip@hflip1_i1_fused"]?.origins).toEqual(["/hflip1"]);
  });

  it("chains a scale through every iteration", () => {
    expect(commandOf(loopGraph([["ffmpeg::scale::v1", { w: "iw/2", h: "-2" }]], 2))).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]scale@scale1_i1=w=iw/2:h=-2[scale1_i1_o0];` +
        "[scale1_i1_o0]scale@scale1_i2=w=iw/2:h=-2[scale1_i2_o0]' -map '[scale1_i2_o0]' -f null -",
    );
  });

  it("passes the input through with 0 iterations", () => {
    expect(commandOf(loopGraph([HFLIP], 0))).toBe(`ffmpeg -filter_complex '${SOURCE}' -map '[testsrc1_o0]' -f null -`);
  });

  it("feeds a tap from inside the body from the last iteration, taking the block with it", () => {
    const graph = loopGraph([HFLIP, "ffmpeg::vflip::v1"], 2, [create("ffmpeg::scale::v1"), wire("/hflip1", "/scale1")]);
    expect(commandOf(graph, { target: "/scale1", passes: false })).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]hflip@hflip1_i1[hflip1_i1_o0];[hflip1_i1_o0]vflip@vflip1_i1[vflip1_i1_o0];` +
        "[vflip1_i1_o0]hflip@hflip1_i2[hflip1_i2_o0];[hflip1_i2_o0]scale@scale1=w=iw/2:h=-2[scale1_o0]' -map '[scale1_o0]' -f null -",
    );
  });

  it("splits the end's result to several consumers after the last iteration", () => {
    const graph = loopGraph([HFLIP], 2, [
      create("ffmpeg::overlay::v1"),
      wire("/block_end1", "/overlay1"),
      wire("/block_end1", "/overlay1", 1),
      display("/overlay1"),
    ]);
    expect(commandOf(graph, { passes: false })).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]hflip@hflip1_i1[hflip1_i1_o0];[hflip1_i1_o0]hflip@hflip1_i2[hflip1_i2_o0];` +
        "[hflip1_i2_o0]split@hflip1_i2_split=2[hflip1_i2_o0_s0][hflip1_i2_o0_s1];" +
        "[hflip1_i2_o0_s0][hflip1_i2_o0_s1]overlay@overlay1=x=10:y=10[overlay1_o0]' -map '[overlay1_o0]' -f null -",
    );
  });

  it("unrolls nested blocks, the inner one inside every outer iteration", () => {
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
    expect(commandOf(graph, { passes: false })).toBe(
      `ffmpeg -filter_complex '${SOURCE};[testsrc1_o0]vflip@vflip1_i1[vflip1_i1_o0];` +
        "[vflip1_i1_o0]hflip@hflip1_i1_i1[hflip1_i1_i1_o0];[hflip1_i1_i1_o0]hflip@hflip1_i2_i1[hflip1_i2_i1_o0];" +
        "[hflip1_i2_i1_o0]vflip@vflip1_i2[vflip1_i2_o0];" +
        "[vflip1_i2_o0]hflip@hflip1_i1_i2[hflip1_i1_i2_o0];[hflip1_i1_i2_o0]hflip@hflip1_i2_i2[hflip1_i2_i2_o0]' " +
        "-map '[hflip1_i2_i2_o0]' -f null -",
    );
  });

  it("repeats a block of audio nodes", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      createBegin("block_end1"),
      create("ffmpeg::volume::v1"),
      createEnd(2),
      wire("/sine1", "/block_begin1"),
      wire("/block_begin1", "/volume1"),
      wire("/volume1", "/block_end1"),
      display("/block_end1"),
    ]);
    expect(commandOf(graph)).toBe(
      "ffmpeg -filter_complex 'sine@sine1=frequency=440:duration=1:sample_rate=44100[sine1_o0];" +
        "[sine1_o0]volume@volume1_i1=volume=0.5[volume1_i1_o0];[volume1_i1_o0]volume@volume1_i2=volume=0.5[volume1_i2_o0]' " +
        "-map '[volume1_i2_o0]' -f null -",
    );
  });

  it("refuses an expression in iterations", () => {
    const graph = loopGraph([HFLIP], 2, [{ type: "parm/set", path: "/block_end1", parm: "iterations", value: { expr: "1+1" } }]);
    const result = compile(graph, ffmpegTypes);
    expect(result).toEqual({ ok: false, problems: [{ type: "expression-unsupported", path: "/block_end1", parm: "iterations" }] });
  });

  it("refuses iterations above the cap", () => {
    const result = compile(loopGraph([HFLIP], 1001), ffmpegTypes);
    expect(result).toEqual({
      ok: false,
      problems: [{ type: "block-iterations", path: "/block_end1", parm: "iterations", value: 1001, max: 1000 }],
    });
  });

  it("refuses a tap from the body of a block with 0 iterations", () => {
    const graph = loopGraph([HFLIP], 0, [create("ffmpeg::scale::v1"), wire("/hflip1", "/scale1")]);
    expect(compile(graph, ffmpegTypes, { target: "/scale1" })).toEqual({
      ok: false,
      problems: [{ type: "block-tap-without-iterations", path: "/hflip1", end: "/block_end1" }],
    });
  });

  it("fails on a broken block upstream, as validate reports it", () => {
    const graph = loopGraph([HFLIP], 2, [{ type: "parm/set", path: "/block_begin1", parm: "block", value: "" }]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.map((problem) => problem.type)).toContain("block-link");
  });

  it("finds a second begin on the end even when only the first is upstream", () => {
    const graph = loopGraph([HFLIP], 2, [create("ffmpeg::block_begin::v1", { block: "../block_end1" })]);
    const result = compile(graph, ffmpegTypes);
    expect(!result.ok && result.problems.map((problem) => problem.type)).toContain("block-begin-count");
  });
});

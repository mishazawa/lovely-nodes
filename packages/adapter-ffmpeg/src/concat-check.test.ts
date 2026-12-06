import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { concatCheck } from "./concat-check.js";
import { ffmpegTypes } from "./node-types.js";
import { ffmpegStreamRules, inferStreams } from "./stream-properties.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { cropIntoConcat } from "./test/concat-graphs.js";

const check = concatCheck(new Set(["ffmpeg::concat::v1"]));

function problemsOf(graph: Graph) {
  return check(graph, ffmpegTypes, inferStreams(graph, ffmpegTypes, ffmpegStreamRules));
}

/** Two testsrc clips with the given parms into concat1, inputs 0 and 1. */
function twoClips(first: Record<string, string | number>, second: Record<string, string | number>): Graph {
  return buildGraph([
    create("ffmpeg::testsrc::v1", first),
    create("ffmpeg::testsrc::v1", second),
    create("ffmpeg::concat::v1"),
    wire("/testsrc1", "/concat1", 0),
    wire("/testsrc2", "/concat1", 1),
    display("/concat1"),
  ]);
}

describe("concatCheck", () => {
  it("names the segment whose size differs from the first one's", () => {
    expect(problemsOf(cropIntoConcat())).toEqual([
      {
        type: "stream-mismatch",
        path: "/concat1",
        property: "size",
        input: 2,
        source: "/crop1",
        value: "160x120",
        reference: { input: 0, source: "/hflip2", value: "320x240" },
      },
    ]);
  });

  it("passes segments made alike again by a scale", () => {
    expect(problemsOf(cropIntoConcat({ scaleBack: true }))).toEqual([]);
  });

  it("reports a frame rate mismatch", () => {
    expect(problemsOf(twoClips({ rate: 25 }, { rate: 10 }))).toEqual([
      expect.objectContaining({ property: "fps", input: 1, value: "10", reference: { input: 0, source: "/testsrc1", value: "25" } }),
    ]);
  });

  it("reports a pixel aspect mismatch", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1", { size: "320x120" }),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::scale::v1", { w: "320", h: "120" }),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/scale1"),
      wire("/scale1", "/concat1", 1),
    ]);
    // Same 320x120 size, but scale1 squashed its pixels to 1:2.
    expect(problemsOf(graph)).toEqual([expect.objectContaining({ property: "sar", input: 1, source: "/scale1", value: "1:2" })]);
  });

  it("never reports unknown values: file inputs, unevaluable expressions", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::scale::v1", { w: "min(iw,100)", h: "-2" }),
      create("ffmpeg::concat::v1"),
      wire("/input1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      wire("/testsrc1", "/scale1"),
      wire("/scale1", "/concat1", 2),
    ]);
    expect(problemsOf(graph)).toEqual([]);
  });

  it("takes the first segment with a known value as the reference", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { size: "640x480" }),
      create("ffmpeg::concat::v1"),
      wire("/input1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      wire("/testsrc2", "/concat1", 2),
    ]);
    expect(problemsOf(graph)).toEqual([
      expect.objectContaining({ property: "size", input: 2, reference: { input: 1, source: "/testsrc1", value: "320x240" } }),
    ]);
  });

  it("skips a bypassed concat, which only forwards input 0", () => {
    const graph = twoClips({ size: "320x240" }, { size: "160x120" });
    expect(problemsOf(buildGraph([]))).toEqual([]);
    const bypassed = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { size: "160x120" }),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/concat1", 1),
      bypass("/concat1"),
    ]);
    expect(problemsOf(graph)).toHaveLength(1);
    expect(problemsOf(bypassed)).toEqual([]);
  });
});

describe("compile with the concat check", () => {
  it("fails the #53 graph with the mismatch instead of handing it to ffmpeg", () => {
    const result = compile(cropIntoConcat(), ffmpegTypes);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems).toEqual([expect.objectContaining({ type: "stream-mismatch", path: "/concat1", input: 2 })]);
  });

  it("compiles it once a scale brings the crop back to 320x240", () => {
    expect(compile(cropIntoConcat({ scaleBack: true }), ffmpegTypes).ok).toBe(true);
  });
});

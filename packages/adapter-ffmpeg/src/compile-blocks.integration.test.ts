// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Compares runs inside the same test, never a stored md5 (ADR 0006).
import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { chainGraph, loopGraph } from "./test/block-graphs.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];

function md5OfGraph(graph: Graph, passes = true): string {
  const compiled = compile(graph, ffmpegTypes, { sink: MD5_SINK, passes });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: blocks", () => {
  it("a block run 3 times renders the same frames as the chain written out", () => {
    const body = ["ffmpeg::transpose::v1", ["ffmpeg::crop::v1", { w: "iw-16", h: "ih-8", x: "4", y: "2" }]] as const;
    const loop = md5OfGraph(loopGraph(body, 3), false);
    expect(loop).toBe(md5OfGraph(chainGraph(body, 3), false));
    // And differs from fewer iterations, so the loop really repeats.
    expect(loop).not.toBe(md5OfGraph(chainGraph(body, 2), false));
  });

  it("a block run 0 times renders the source unchanged", () => {
    expect(md5OfGraph(loopGraph(["ffmpeg::hflip::v1"], 0))).toBe(md5OfGraph(chainGraph([], 0)));
  });

  it("an unrolled block folded by the rewrite passes renders as the chain", () => {
    const body = ["ffmpeg::transpose::v1", "ffmpeg::hflip::v1"] as const;
    expect(md5OfGraph(loopGraph(body, 3))).toBe(md5OfGraph(chainGraph(body, 3), false));
  });
});

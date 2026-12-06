// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Cloned generator chains must give the same frames as the split they replace: both
// commands are compiled from the same graph and hashed in the same test (ADR 0006).
import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, createCompiler, ffmpegChecks } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { ffmpegTypes } from "./node-types.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { fanOutIntoConcat } from "./test/concat-graphs.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];

/** The same compiler, but treating no source as a generator: shared sources stay split. */
const compileWithSplit = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { checks: ffmpegChecks, generators: new Set() });

function argsOf(result: ReturnType<typeof compile>): readonly string[] {
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.args;
}

function cloneAndSplitHashes(graph: Graph): { cloned: string; split: string } {
  const cloned = argsOf(compile(graph, ffmpegTypes, { sink: MD5_SINK }));
  const split = argsOf(compileWithSplit(graph, ffmpegTypes, { sink: MD5_SINK }));
  expect(cloned.join(" ")).not.toContain("split");
  expect(split.join(" ")).toContain("split");
  return { cloned: md5Of(cloned), split: md5Of(split) };
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: cloned generator branches", () => {
  it("the #55 graph hashes the same cloned as split", () => {
    const { cloned, split } = cloneAndSplitHashes(fanOutIntoConcat());
    expect(cloned).toBe(split);
  });

  it("a sine shared by aconcat segments hashes the same cloned as split", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::volume::v1"),
      create("ffmpeg::aconcat::v1"),
      wire("/sine1", "/aconcat1", 0),
      wire("/sine1", "/volume1"),
      wire("/volume1", "/aconcat1", 1),
      display("/aconcat1"),
    ]);
    const { cloned, split } = cloneAndSplitHashes(graph);
    expect(cloned).toBe(split);
  });
});

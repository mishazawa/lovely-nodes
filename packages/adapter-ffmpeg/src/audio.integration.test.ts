// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Audio graphs, compiled, must hash the same as a hand-written ffmpeg command in the
// same test; never a stored md5 (ADR 0006).
import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];
const VIDEO_SOURCE = "testsrc2=size=320x240:rate=25:duration=1";
const AUDIO_SOURCE = "sine=frequency=440:duration=1:sample_rate=44100";
const VIDEO = 0;
const AUDIO = 1;

function md5OfGraph(graph: Graph): string {
  const compiled = compile(graph, ffmpegTypes, { sink: MD5_SINK });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

const plainSine = (): string => md5Of(["-f", "lavfi", "-i", AUDIO_SOURCE, ...MD5_SINK]);

describe.skipIf(!hasFfmpeg())("ffmpeg integration: audio", () => {
  it("sine → volume renders the same samples as the hand-written -af filter", () => {
    const graph = buildGraph([create("ffmpeg::sine::v1"), create("ffmpeg::volume::v1"), wire("/sine1", "/volume1"), display("/volume1")]);
    const compiled = md5OfGraph(graph);
    expect(compiled).toBe(md5Of(["-f", "lavfi", "-i", AUDIO_SOURCE, "-af", "volume=0.5", ...MD5_SINK]));
    // Guards against a vacuous pass: the volume change must reach the samples.
    expect(compiled).not.toBe(plainSine());
  });

  it("a testsrc and a sine muxed through a bypassed output hash like the hand-written two -map command", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::sine::v1"),
      create("ffmpeg::output::v1"),
      wire("/testsrc1", "/output1", VIDEO),
      wire("/sine1", "/output1", AUDIO),
      display("/output1"),
      bypass("/output1"),
    ]);
    const compiled = md5OfGraph(graph);
    const handWritten = ["-f", "lavfi", "-i", VIDEO_SOURCE, "-f", "lavfi", "-i", AUDIO_SOURCE, "-map", "0:v", "-map", "1:a", ...MD5_SINK];
    expect(compiled).toBe(md5Of(handWritten));
    // Both streams must be in the hash: video alone hashes differently.
    expect(compiled).not.toBe(md5Of(["-f", "lavfi", "-i", VIDEO_SOURCE, ...MD5_SINK]));
    expect(compiled).not.toBe(plainSine());
  });
});

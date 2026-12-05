// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Compares two runs inside the same test, never a stored md5 (ADR 0006).
import { applyCommand, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];

function build(commands: readonly Command[]): Graph {
  let graph = emptyGraph();
  for (const command of commands) {
    const result = applyCommand(graph, command, ffmpegTypes);
    if (!result.ok) throw new Error(result.error.type);
    graph = result.graph;
  }
  return graph;
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration", () => {
  const graph = build([
    { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/" },
    { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/" },
    { type: "wire/connect", from: { node: "/testsrc1", output: 0 }, to: { node: "/hflip1", input: 0 } },
  ]);

  it("compiled testsrc → hflip renders the same frames as a hand-written command", () => {
    const compiled = compile(graph, ffmpegTypes, { target: "/hflip1", sink: MD5_SINK });
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));

    const handWritten = ["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25:duration=1", "-vf", "hflip", ...MD5_SINK];
    const unflipped = ["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25:duration=1", ...MD5_SINK];

    const compiledMd5 = md5Of(compiled.args);
    expect(compiledMd5).toBe(md5Of(handWritten));
    // Guards against a vacuous pass: the flip must actually change the frames.
    expect(compiledMd5).not.toBe(md5Of(unflipped));
  });
});

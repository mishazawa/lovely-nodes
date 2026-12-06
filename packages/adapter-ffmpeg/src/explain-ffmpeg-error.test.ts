import { describe, expect, it } from "vitest";
import { createCompiler } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { explainFfmpegError } from "./explain-ffmpeg-error.js";
import { ffmpegTypes } from "./node-types.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { cropIntoConcat } from "./test/concat-graphs.js";

/** The #53 graph compiled without the concat check, so ffmpeg would see the mismatch, and with testsrc split rather than cloned. */
const compiled = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { generators: new Set() })(cropIntoConcat(), ffmpegTypes);

const MISMATCH =
  "Input link in0:v0 parameters (size 160x120, SAR 1:1) do not match the corresponding output link in0:v0 parameters (320x240, SAR 1:1)";

describe("explainFfmpegError", () => {
  it("names the concat segment by its size when ffmpeg's pad name says in0", () => {
    expect(explainFfmpegError(`[concat@concat1 @ 0x12ee3cf30] ${MISMATCH}\n`, compiled)).toEqual([
      "concat1, input 2 (crop1): size 160x120 ≠ 320x240",
    ]);
  });

  it("trusts a segment number past 0 in the pad name", () => {
    const line = "[concat@concat1 @ 0x1] Input link in1:v0 parameters (size 160x120, SAR 1:2) do not match the corresponding output link in0:v0 parameters (320x240, SAR 1:1)";
    expect(explainFfmpegError(line, compiled)).toEqual(["concat1, input 1 (hflip3): size 160x120 ≠ 320x240, SAR 1:2 ≠ 1:1"]);
  });

  it("says 'a segment' when no single segment matches", () => {
    const line = "[concat@concat1 @ 0x1] Input link in0:v0 parameters (size 64x64, SAR 1:1) do not match the corresponding output link in0:v0 parameters (320x240, SAR 1:1)";
    expect(explainFfmpegError(line, compiled)).toEqual(["concat1, a segment: size 64x64 ≠ 320x240"]);
  });

  it("names the node for any line from a filter it emitted, and instances mentioned in it", () => {
    expect(explainFfmpegError("[concat@concat1 @ 0xabc] Failed to configure output pad on concat@concat1", compiled)).toEqual([
      "concat1: Failed to configure output pad on concat1",
    ]);
    expect(explainFfmpegError("[split@testsrc1_split @ 0x1] something", compiled)).toEqual(["split of testsrc1: something"]);
  });

  it("passes other lines through unchanged and drops blank ones", () => {
    const stderr = "[fc#0 @ 0x1] Error configuring filter graph: Invalid argument\n\n[other@thing @ 0x2] hi\r\nplain line\n";
    expect(explainFfmpegError(stderr, compiled)).toEqual([
      "[fc#0 @ 0x1] Error configuring filter graph: Invalid argument",
      "[other@thing @ 0x2] hi",
      "plain line",
    ]);
  });

  it("passes everything through for a failed compile", () => {
    expect(explainFfmpegError(`[concat@concat1 @ 0x1] ${MISMATCH}`, { ok: false, problems: [] })).toEqual([`[concat@concat1 @ 0x1] ${MISMATCH}`]);
  });
});

// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// The #53 graph compiled without the concat check makes ffmpeg fail; its log, explained
// through the source map, must name the concat node and the cropped segment.
import { describe, expect, it } from "vitest";
import { createCompiler } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { explainFfmpegError } from "./explain-ffmpeg-error.js";
import { ffmpegTypes } from "./node-types.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { cropIntoConcat } from "./test/concat-graphs.js";
import { hasFfmpeg, runFfmpeg } from "./test/run-ffmpeg.js";

describe.skipIf(!hasFfmpeg())("ffmpeg integration: explaining ffmpeg errors", () => {
  it("names concat1 and its crop1 segment for the size mismatch ffmpeg reports", () => {
    const compiled = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { generators: new Set() })(cropIntoConcat(), ffmpegTypes, { sink: ["-f", "null", "-"] });
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
    const run = runFfmpeg(compiled.args);
    expect(run.status).not.toBe(0);
    // ffmpeg names the filter by the instance name the compiler gave it.
    expect(run.stderr).toMatch(/^\[concat@concat1 @ 0x[0-9a-f]+\] /m);
    const explained = explainFfmpegError(run.stderr, compiled);
    expect(explained).toContain("concat1, input 2 (crop1): size 160x120 ≠ 320x240");
    expect(explained).toContain("concat1: Failed to configure output pad on concat1");
  });
});

// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// The #53 graph: once a scale brings the cropped branch back to the others' size, the
// compile passes the concat check and ffmpeg runs it, hashing like a hand-written command.
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { cropIntoConcat } from "./test/concat-graphs.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];
const SOURCE = "testsrc2=size=320x240:rate=25:duration=1";

describe.skipIf(!hasFfmpeg())("ffmpeg integration: concat check", () => {
  it("runs the crop → scale branch the check lets through", () => {
    const compiled = compile(cropIntoConcat({ scaleBack: true }), ffmpegTypes, { sink: MD5_SINK });
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
    const handWritten = md5Of([
      "-filter_complex",
      `${SOURCE},split=3[a][b][c];[a]hflip,hflip[a2];[b]hflip[b2];[c]hflip,crop=iw/2:ih/2,scale=320:240[c2];[a2][b2][c2]concat=n=3[out]`,
      "-map",
      "[out]",
      ...MD5_SINK,
    ]);
    expect(md5Of(compiled.args)).toBe(handWritten);
  });
});

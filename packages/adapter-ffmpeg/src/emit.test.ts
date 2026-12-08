import { describe, expect, it } from "vitest";
import {
  amixFilter,
  chainText,
  concatFilter,
  emitNode,
  ffmpegEmitters,
  fileInput,
  fileOutput,
  optionsFilter,
  type EmitContext,
  type Emission,
} from "./emit.js";
import { ffmpegNodeTypes } from "./node-types.js";

const NONE: EmitContext = { multiInputs: 0 };

/** A filter emission's chain as text without instance names; undefined for other emissions. */
function textOf(emission: Emission | undefined): string | undefined {
  return emission?.kind === "filter" ? chainText(emission.filters) : undefined;
}

describe("optionsFilter", () => {
  it("writes name=k=v:k=v in the given parm order", () => {
    expect(textOf(optionsFilter("scale", ["w", "h"])({ h: 240, w: 320 }, NONE))).toBe("scale=w=320:h=240");
  });

  it("writes the bare name when there are no options", () => {
    expect(textOf(optionsFilter("hflip", [])({}, NONE))).toBe("hflip");
  });
});

describe("fileInput and fileOutput", () => {
  it("take the file parm", () => {
    expect(fileInput()({ file: "a.mp4" }, NONE)).toEqual({ kind: "input", file: "a.mp4" });
    expect(fileOutput()({ file: "b.mp4" }, NONE)).toEqual({ kind: "output", file: "b.mp4" });
  });
});

describe("amixFilter", () => {
  it("takes N from the multi-input and writes the toggle as 1 or 0", () => {
    expect(textOf(amixFilter()({ duration: "longest", normalize: true }, { multiInputs: 3 }))).toBe("amix=inputs=3:duration=longest:normalize=1");
    expect(textOf(amixFilter()({ duration: "first", normalize: false }, { multiInputs: 2 }))).toBe("amix=inputs=2:duration=first:normalize=0");
  });
});

describe("concatFilter", () => {
  it("takes N from the multi-input and the stream counts per segment from its arguments", () => {
    expect(textOf(concatFilter(1, 0)({}, { multiInputs: 2 }))).toBe("concat=n=2:v=1:a=0");
    expect(textOf(concatFilter(0, 1)({}, { multiInputs: 4 }))).toBe("concat=n=4:v=0:a=1");
  });
});

describe("emitNode with the ffmpeg table", () => {
  it("emits testsrc as a testsrc2 source", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::testsrc::v1", { size: "320x240", rate: 25, duration: 1 }))).toBe("testsrc2=size=320x240:rate=25:duration=1");
  });

  it("emits transpose with its dir token", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::transpose::v1", { dir: "cclock" }))).toBe("transpose=dir=cclock");
  });

  it("emits hflip and vflip", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::hflip::v1", {}))).toBe("hflip");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::vflip::v1", {}))).toBe("vflip");
  });

  it("emits input and output as files", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::input::v1", { file: "in.mp4" })).toEqual({ kind: "input", file: "in.mp4" });
    expect(emitNode(ffmpegEmitters, "ffmpeg::output::v1", { file: "out.mp4" })).toEqual({ kind: "output", file: "out.mp4" });
  });

  it("emits scale, crop, fps and overlay through the generic emitter", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::scale::v1", { w: "iw/2", h: "-2" }))).toBe("scale=w=iw/2:h=-2");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::crop::v1", { w: "100", h: "80", x: "0", y: "(ih-oh)/2" }))).toBe("crop=w=100:h=80:x=0:y=(ih-oh)/2");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::fps::v1", { fps: 12.5 }))).toBe("fps=fps=12.5");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::overlay::v1", { x: "W-w-10", y: "10" }))).toBe("overlay=x=W-w-10:y=10");
  });

  it("emits sine and volume through the generic emitter", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::sine::v1", { frequency: 440, duration: 1, sample_rate: 44100 }))).toBe("sine=frequency=440:duration=1:sample_rate=44100");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::volume::v1", { volume: "6dB" }))).toBe("volume=volume=6dB");
  });

  it("escapes expressions that contain filtergraph separators", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::scale::v1", { w: "min(iw,320)", h: "-2" }))).toBe("scale=w=min(iw\\,320):h=-2");
  });

  it("emits trim with setpts so the kept part starts at 0", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::trim::v1", { start: 0.2, duration: 0.5 }))).toBe("trim=start=0.2:duration=0.5,setpts=PTS-STARTPTS");
  });

  it("emits drawtext with its text drawn literally", () => {
    const parms = { text: "it's 100%: [a], b;", x: "10", y: "10", fontsize: 24, fontcolor: "white" };
    // drawtext level: 100\% · option level: it\'s, 100\\%\: · graph level doubles those and escapes [ ] , ;
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::drawtext::v1", parms))).toBe("drawtext=text=it\\\\\\'s 100\\\\\\\\%\\\\: \\[a\\]\\, b\\;:x=10:y=10:fontsize=24:fontcolor=white");
  });

  it("emits amix, concat and aconcat with N from the context", () => {
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::amix::v1", { duration: "shortest", normalize: true }, { multiInputs: 2 }))).toBe("amix=inputs=2:duration=shortest:normalize=1");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::concat::v1", {}, { multiInputs: 3 }))).toBe("concat=n=3:v=1:a=0");
    expect(textOf(emitNode(ffmpegEmitters, "ffmpeg::aconcat::v1", {}, { multiInputs: 2 }))).toBe("concat=n=2:v=0:a=1");
  });

  it("has an emitter for every ffmpeg node type but the block's, which the compile unrolls away", () => {
    for (const nodeType of ffmpegNodeTypes) {
      expect(Object.hasOwn(ffmpegEmitters, nodeType.type), nodeType.type).toBe(nodeType.block === undefined);
    }
  });

  it("returns undefined for a type without an emitter", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::nope::v1", {})).toBeUndefined();
    expect(emitNode(ffmpegEmitters, "toString", {})).toBeUndefined();
  });
});

describe("chainText", () => {
  const chain = [
    { name: "trim", options: "start=0:duration=1" },
    { name: "setpts", options: "PTS-STARTPTS" },
    { name: "hflip", options: "" },
  ];

  it("joins a chain with commas, bare names for filters without options", () => {
    expect(chainText(chain)).toBe("trim=start=0:duration=1,setpts=PTS-STARTPTS,hflip");
  });

  it("adds each filter's instance name with @", () => {
    expect(chainText(chain, ["trim1", "trim1_setpts", "trim1_hflip"])).toBe(
      "trim@trim1=start=0:duration=1,setpts@trim1_setpts=PTS-STARTPTS,hflip@trim1_hflip",
    );
  });
});

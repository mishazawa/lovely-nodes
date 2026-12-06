import { describe, expect, it } from "vitest";
import { emitNode, ffmpegEmitters, fileInput, fileOutput, optionsFilter } from "./emit.js";
import { ffmpegNodeTypes } from "./node-types.js";

describe("optionsFilter", () => {
  it("writes name=k=v:k=v in the given parm order", () => {
    expect(optionsFilter("scale", ["w", "h"])({ h: 240, w: 320 })).toEqual({ kind: "filter", text: "scale=w=320:h=240" });
  });

  it("writes the bare name when there are no options", () => {
    expect(optionsFilter("hflip", [])({})).toEqual({ kind: "filter", text: "hflip" });
  });
});

describe("fileInput and fileOutput", () => {
  it("take the file parm", () => {
    expect(fileInput()({ file: "a.mp4" })).toEqual({ kind: "input", file: "a.mp4" });
    expect(fileOutput()({ file: "b.mp4" })).toEqual({ kind: "output", file: "b.mp4" });
  });
});

describe("emitNode with the ffmpeg table", () => {
  it("emits testsrc as a testsrc2 source", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::testsrc::v1", { size: "320x240", rate: 25, duration: 1 })).toEqual({
      kind: "filter",
      text: "testsrc2=size=320x240:rate=25:duration=1",
    });
  });

  it("emits transpose with its dir token", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::transpose::v1", { dir: "cclock" })).toEqual({
      kind: "filter",
      text: "transpose=dir=cclock",
    });
  });

  it("emits hflip and vflip", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::hflip::v1", {})).toEqual({ kind: "filter", text: "hflip" });
    expect(emitNode(ffmpegEmitters, "ffmpeg::vflip::v1", {})).toEqual({ kind: "filter", text: "vflip" });
  });

  it("emits input and output as files", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::input::v1", { file: "in.mp4" })).toEqual({ kind: "input", file: "in.mp4" });
    expect(emitNode(ffmpegEmitters, "ffmpeg::output::v1", { file: "out.mp4" })).toEqual({ kind: "output", file: "out.mp4" });
  });

  it("emits scale, crop, fps and overlay through the generic emitter", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::scale::v1", { w: "iw/2", h: "-2" })).toEqual({ kind: "filter", text: "scale=w=iw/2:h=-2" });
    expect(emitNode(ffmpegEmitters, "ffmpeg::crop::v1", { w: "100", h: "80", x: "0", y: "(ih-oh)/2" })).toEqual({
      kind: "filter",
      text: "crop=w=100:h=80:x=0:y=(ih-oh)/2",
    });
    expect(emitNode(ffmpegEmitters, "ffmpeg::fps::v1", { fps: 12.5 })).toEqual({ kind: "filter", text: "fps=fps=12.5" });
    expect(emitNode(ffmpegEmitters, "ffmpeg::overlay::v1", { x: "W-w-10", y: "10" })).toEqual({
      kind: "filter",
      text: "overlay=x=W-w-10:y=10",
    });
  });

  it("emits sine and volume through the generic emitter", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::sine::v1", { frequency: 440, duration: 1, sample_rate: 44100 })).toEqual({
      kind: "filter",
      text: "sine=frequency=440:duration=1:sample_rate=44100",
    });
    expect(emitNode(ffmpegEmitters, "ffmpeg::volume::v1", { volume: "6dB" })).toEqual({ kind: "filter", text: "volume=volume=6dB" });
  });

  it("escapes expressions that contain filtergraph separators", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::scale::v1", { w: "min(iw,320)", h: "-2" })).toEqual({
      kind: "filter",
      text: "scale=w=min(iw\\,320):h=-2",
    });
  });

  it("emits trim with setpts so the kept part starts at 0", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::trim::v1", { start: 0.2, duration: 0.5 })).toEqual({
      kind: "filter",
      text: "trim=start=0.2:duration=0.5,setpts=PTS-STARTPTS",
    });
  });

  it("emits drawtext with its text drawn literally", () => {
    const parms = { text: "it's 100%: [a], b;", x: "10", y: "10", fontsize: 24, fontcolor: "white" };
    expect(emitNode(ffmpegEmitters, "ffmpeg::drawtext::v1", parms)).toEqual({
      kind: "filter",
      // drawtext level: 100\% · option level: it\'s, 100\\%\: · graph level doubles those and escapes [ ] , ;
      text: "drawtext=text=it\\\\\\'s 100\\\\\\\\%\\\\: \\[a\\]\\, b\\;:x=10:y=10:fontsize=24:fontcolor=white",
    });
  });

  it("has an emitter for every ffmpeg node type", () => {
    for (const nodeType of ffmpegNodeTypes) expect(Object.hasOwn(ffmpegEmitters, nodeType.type)).toBe(true);
  });

  it("returns undefined for a type without an emitter", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::nope::v1", {})).toBeUndefined();
    expect(emitNode(ffmpegEmitters, "toString", {})).toBeUndefined();
  });
});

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

  it("has an emitter for every ffmpeg node type", () => {
    for (const nodeType of ffmpegNodeTypes) expect(Object.hasOwn(ffmpegEmitters, nodeType.type)).toBe(true);
  });

  it("returns undefined for a type without an emitter", () => {
    expect(emitNode(ffmpegEmitters, "ffmpeg::nope::v1", {})).toBeUndefined();
    expect(emitNode(ffmpegEmitters, "toString", {})).toBeUndefined();
  });
});

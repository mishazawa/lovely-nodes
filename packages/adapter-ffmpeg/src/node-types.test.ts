import { getNodeType } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";

function parmDefaults(ref: string): [string, unknown][] | undefined {
  return getNodeType(ffmpegTypes, ref)?.parms.map((parm) => [parm.name, parm.default]);
}

describe("ffmpeg node types", () => {
  it("registers testsrc as a video source with size, rate and duration", () => {
    const testsrc = getNodeType(ffmpegTypes, "ffmpeg::testsrc::v1");
    expect(testsrc?.inputs).toEqual([]);
    expect(testsrc?.outputs).toEqual([{ type: "video" }]);
    expect(testsrc?.minInputs).toBe(0);
    expect(parmDefaults("ffmpeg::testsrc::v1")).toEqual([
      ["size", "320x240"],
      ["rate", 25],
      ["duration", 1],
    ]);
  });

  it("registers input as a video source with a file", () => {
    const input = getNodeType(ffmpegTypes, "ffmpeg::input::v1");
    expect(input?.inputs).toEqual([]);
    expect(input?.outputs).toEqual([{ type: "video" }]);
    expect(input?.minInputs).toBe(0);
    expect(parmDefaults("ffmpeg::input::v1")).toEqual([["file", "input.mp4"]]);
  });

  it("registers transpose with a dir menu of the four ffmpeg directions", () => {
    const transpose = getNodeType(ffmpegTypes, "ffmpeg::transpose::v1");
    expect(transpose?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(transpose?.outputs).toEqual([{ type: "video" }]);
    expect(transpose?.minInputs).toBe(1);
    const dir = transpose?.parms[0];
    expect(dir?.name).toBe("dir");
    expect(dir?.type).toBe("menu");
    expect(dir?.default).toBe("clock");
    expect(dir?.menuItems).toEqual(["clock", "cclock", "clock_flip", "cclock_flip"]);
    expect(dir?.menuLabels).toHaveLength(4);
  });

  it.each(["ffmpeg::hflip::v1", "ffmpeg::vflip::v1"])("registers %s as one required video input to one video output", (ref) => {
    const flip = getNodeType(ffmpegTypes, ref);
    expect(flip?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(flip?.outputs).toEqual([{ type: "video" }]);
    expect(flip?.minInputs).toBe(1);
    expect(flip?.parms).toEqual([]);
  });

  it("registers output as one required video input, no outputs, and a file", () => {
    const output = getNodeType(ffmpegTypes, "ffmpeg::output::v1");
    expect(output?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(output?.outputs).toEqual([]);
    expect(output?.minInputs).toBe(1);
    expect(parmDefaults("ffmpeg::output::v1")).toEqual([["file", "output.mp4"]]);
  });

  it("registers every listed node type", () => {
    expect(Object.keys(ffmpegTypes).sort()).toEqual(ffmpegNodeTypes.map((t) => t.type).sort());
    expect(ffmpegNodeTypes).toHaveLength(6);
  });
});

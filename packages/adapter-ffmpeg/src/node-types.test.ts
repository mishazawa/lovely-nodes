import { getNodeType } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";

describe("ffmpeg node types", () => {
  it("registers testsrc as a video source with size, rate and duration", () => {
    const testsrc = getNodeType(ffmpegTypes, "ffmpeg::testsrc::v1");
    expect(testsrc?.inputs).toEqual([]);
    expect(testsrc?.outputs).toEqual([{ type: "video" }]);
    expect(testsrc?.parms.map((parm) => [parm.name, parm.default])).toEqual([
      ["size", "320x240"],
      ["rate", 25],
      ["duration", 1],
    ]);
  });

  it("registers hflip as one video input to one video output", () => {
    const hflip = getNodeType(ffmpegTypes, "ffmpeg::hflip::v1");
    expect(hflip?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(hflip?.outputs).toEqual([{ type: "video" }]);
    expect(hflip?.parms).toEqual([]);
  });

  it("registers every listed node type", () => {
    expect(Object.keys(ffmpegTypes).sort()).toEqual(ffmpegNodeTypes.map((t) => t.type).sort());
  });
});

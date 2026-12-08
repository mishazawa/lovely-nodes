import { getNodeType, holdsValue, type ParmTemplate, type ValueParmTemplate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";

function parmDefaults(ref: string): [string, unknown][] | undefined {
  return getNodeType(ffmpegTypes, ref)?.parms.map((parm) => [parm.name, holdsValue(parm) ? parm.default : undefined]);
}

/** The template when it holds a value; undefined for a button or no template. */
function valueParm(parm: ParmTemplate | undefined): ValueParmTemplate | undefined {
  return parm !== undefined && holdsValue(parm) ? parm : undefined;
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

  it("registers input as a file source with a video and an audio output", () => {
    const input = getNodeType(ffmpegTypes, "ffmpeg::input::v1");
    expect(input?.inputs).toEqual([]);
    expect(input?.outputs).toEqual([
      { type: "video", label: "Video" },
      { type: "audio", label: "Audio" },
    ]);
    expect(input?.minInputs).toBe(0);
    expect(parmDefaults("ffmpeg::input::v1")).toEqual([["file", "input.mp4"]]);
  });

  it("registers transpose with a dir menu of the four ffmpeg directions", () => {
    const transpose = getNodeType(ffmpegTypes, "ffmpeg::transpose::v1");
    expect(transpose?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(transpose?.outputs).toEqual([{ type: "video" }]);
    expect(transpose?.minInputs).toBe(1);
    const dir = valueParm(transpose?.parms[0]);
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

  it("registers output with optional video and audio inputs, no outputs, and a file", () => {
    const output = getNodeType(ffmpegTypes, "ffmpeg::output::v1");
    expect(output?.inputs).toEqual([
      { accepts: ["video"], label: "Video" },
      { accepts: ["audio"], label: "Audio" },
    ]);
    expect(output?.outputs).toEqual([]);
    expect(output?.minInputs).toBe(0);
    expect(parmDefaults("ffmpeg::output::v1")).toEqual([["file", "output.mp4"]]);
  });

  it.each([
    ["ffmpeg::scale::v1", [["w", "iw/2"], ["h", "-2"]]],
    ["ffmpeg::crop::v1", [["w", "iw/2"], ["h", "ih/2"], ["x", "(iw-ow)/2"], ["y", "(ih-oh)/2"]]],
    ["ffmpeg::trim::v1", [["start", 0], ["duration", 0.5]]],
    ["ffmpeg::fps::v1", [["fps", 10]]],
    [
      "ffmpeg::drawtext::v1",
      [["text", "lovely-nodes"], ["x", "10"], ["y", "10"], ["fontsize", 24], ["fontcolor", "white"]],
    ],
  ])("registers %s as one required video input to one video output", (ref, defaults) => {
    const nodeType = getNodeType(ffmpegTypes, ref);
    expect(nodeType?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(nodeType?.outputs).toEqual([{ type: "video" }]);
    expect(nodeType?.minInputs).toBe(1);
    expect(parmDefaults(ref)).toEqual(defaults);
  });

  it("registers overlay with two required video inputs, main then overlay", () => {
    const overlay = getNodeType(ffmpegTypes, "ffmpeg::overlay::v1");
    expect(overlay?.inputs).toEqual([
      { accepts: ["video"], label: "Main" },
      { accepts: ["video"], label: "Overlay" },
    ]);
    expect(overlay?.outputs).toEqual([{ type: "video" }]);
    expect(overlay?.minInputs).toBe(2);
    expect(parmDefaults("ffmpeg::overlay::v1")).toEqual([
      ["x", "10"],
      ["y", "10"],
    ]);
  });

  it("registers sine as an audio source with frequency, duration and sample rate", () => {
    const sine = getNodeType(ffmpegTypes, "ffmpeg::sine::v1");
    expect(sine?.inputs).toEqual([]);
    expect(sine?.outputs).toEqual([{ type: "audio" }]);
    expect(sine?.minInputs).toBe(0);
    expect(parmDefaults("ffmpeg::sine::v1")).toEqual([
      ["frequency", 440],
      ["duration", 1],
      ["sample_rate", 44100],
    ]);
  });

  it("registers volume as one required audio input to one audio output", () => {
    const volume = getNodeType(ffmpegTypes, "ffmpeg::volume::v1");
    expect(volume?.inputs).toEqual([{ accepts: ["audio"] }]);
    expect(volume?.outputs).toEqual([{ type: "audio" }]);
    expect(volume?.minInputs).toBe(1);
    expect(parmDefaults("ffmpeg::volume::v1")).toEqual([["volume", "0.5"]]);
  });

  it("registers amix as an audio multi-input (min 1) to one audio output, with duration and normalize", () => {
    const amix = getNodeType(ffmpegTypes, "ffmpeg::amix::v1");
    expect(amix?.inputs).toEqual([]);
    expect(amix?.multiInput).toEqual({ accepts: ["audio"], min: 1 });
    expect(amix?.outputs).toEqual([{ type: "audio" }]);
    expect(parmDefaults("ffmpeg::amix::v1")).toEqual([
      ["duration", "longest"],
      ["normalize", true],
    ]);
    const duration = valueParm(amix?.parms[0]);
    expect(duration?.type).toBe("menu");
    expect(duration?.menuItems).toEqual(["longest", "shortest", "first"]);
    expect(duration?.menuLabels).toHaveLength(3);
    expect(amix?.parms[1]?.type).toBe("toggle");
  });

  it.each([
    ["ffmpeg::concat::v1", "video"],
    ["ffmpeg::aconcat::v1", "audio"],
  ])("registers %s as a %s multi-input (min 1) to one output of that type", (ref, portType) => {
    const nodeType = getNodeType(ffmpegTypes, ref);
    expect(nodeType?.inputs).toEqual([]);
    expect(nodeType?.multiInput).toEqual({ accepts: [portType], min: 1 });
    expect(nodeType?.outputs).toEqual([{ type: portType }]);
    expect(nodeType?.parms).toEqual([]);
  });

  it("registers block_begin as a block begin linked through its node parm `block`", () => {
    const begin = getNodeType(ffmpegTypes, "ffmpeg::block_begin::v1");
    expect(begin?.block).toEqual({ role: "begin", link: "block" });
    expect(begin?.inputs.map((port) => port.accepts)).toEqual([["video", "audio"]]);
    expect(begin?.outputs.map((port) => port.type)).toEqual(["*"]);
    expect(begin?.minInputs).toBe(1);
    expect(valueParm(begin?.parms[0])?.type).toBe("node");
    expect(parmDefaults("ffmpeg::block_begin::v1")).toEqual([["block", ""]]);
  });

  it("registers block_end as a block end with an int `iterations`, default 1", () => {
    const end = getNodeType(ffmpegTypes, "ffmpeg::block_end::v1");
    expect(end?.block).toEqual({ role: "end" });
    expect(end?.inputs.map((port) => port.accepts)).toEqual([["video", "audio"]]);
    expect(end?.outputs.map((port) => port.type)).toEqual(["*"]);
    expect(end?.minInputs).toBe(1);
    expect(valueParm(end?.parms[0])?.type).toBe("int");
    expect(valueParm(end?.parms[0])?.range).toEqual([0, 10]);
    expect(parmDefaults("ffmpeg::block_end::v1")).toEqual([["iterations", 1]]);
  });

  it("registers every listed node type", () => {
    expect(Object.keys(ffmpegTypes).sort()).toEqual(ffmpegNodeTypes.map((t) => t.type).sort());
    expect(ffmpegNodeTypes).toHaveLength(19);
  });
});

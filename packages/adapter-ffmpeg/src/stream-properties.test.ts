import type { ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegStreamRules, inferStreams, ratio, type StreamProperties, type StreamRule } from "./stream-properties.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, bypass, create, wire } from "./test/build-graph.js";

const SQUARE = ratio(1, 1);
const TESTSRC: StreamProperties = { w: 320, h: 240, sar: SQUARE, fps: 25, duration: 1 };

function rule(nodeType: string): StreamRule {
  const found = ffmpegStreamRules[nodeType];
  if (found === undefined) throw new Error(`no rule for ${nodeType}`);
  return found;
}

/** What `nodeType` with `parms` makes of a default testsrc (320x240, 1:1, 25 fps, 1 s). */
function after(nodeType: string, parms: Readonly<Record<string, ParmValue>>, input: StreamProperties = TESTSRC): StreamProperties {
  return rule(nodeType)(parms, [input]);
}

describe("stream rules", () => {
  it("testsrc reads size, rate and duration from its parms, with square pixels", () => {
    expect(rule("ffmpeg::testsrc::v1")({ size: "320x240", rate: 25, duration: 1 }, [])).toEqual(TESTSRC);
    expect(rule("ffmpeg::testsrc::v1")({ size: "hd1080", rate: 30, duration: 0 }, [])).toEqual({ sar: SQUARE, fps: 30 });
  });

  it("hflip, vflip, drawtext and overlay pass input 0 through", () => {
    expect(after("ffmpeg::hflip::v1", {})).toEqual(TESTSRC);
    expect(after("ffmpeg::vflip::v1", {})).toEqual(TESTSRC);
    expect(after("ffmpeg::drawtext::v1", { text: "a" })).toEqual(TESTSRC);
    expect(rule("ffmpeg::overlay::v1")({ x: "10", y: "10" }, [TESTSRC, { w: 16, h: 16 }])).toEqual(TESTSRC);
  });

  it("transpose swaps width and height and turns the pixel aspect over", () => {
    expect(after("ffmpeg::transpose::v1", { dir: "clock" })).toEqual({ ...TESTSRC, w: 240, h: 320 });
    expect(after("ffmpeg::transpose::v1", { dir: "clock" }, { w: 100, h: 50, sar: ratio(4, 3) })).toEqual({ w: 50, h: 100, sar: ratio(3, 4) });
  });

  it("fps sets the frame rate", () => {
    expect(after("ffmpeg::fps::v1", { fps: 10 })).toEqual({ ...TESTSRC, fps: 10 });
  });

  it("trim keeps at most its duration of what remains after start", () => {
    expect(after("ffmpeg::trim::v1", { start: 0, duration: 0.5 })).toEqual({ ...TESTSRC, duration: 0.5 });
    expect(after("ffmpeg::trim::v1", { start: 0.75, duration: 0.5 })).toEqual({ ...TESTSRC, duration: 0.25 });
    expect(after("ffmpeg::trim::v1", { start: 0.25, duration: 0 })).toEqual({ ...TESTSRC, duration: 0.75 });
    expect(after("ffmpeg::trim::v1", { start: 0, duration: 2 }, {})).toEqual({ duration: 2 });
  });

  it("crop evaluates its size expressions, centre defaults included", () => {
    expect(after("ffmpeg::crop::v1", { w: "iw/2", h: "ih/2", x: "(iw-ow)/2", y: "(ih-oh)/2" })).toEqual({ ...TESTSRC, w: 160, h: 120 });
    expect(after("ffmpeg::crop::v1", { w: "oh", h: "in_h/2", x: "0", y: "0" })).toEqual({ ...TESTSRC, w: 120, h: 120 });
  });

  it("crop leaves odd sizes and unevaluable expressions unknown", () => {
    expect(after("ffmpeg::crop::v1", { w: "161", h: "120", x: "0", y: "0" })).toEqual({ sar: SQUARE, fps: 25, duration: 1, h: 120 });
    expect(after("ffmpeg::crop::v1", { w: "min(iw,100)", h: "ih/2", x: "0", y: "0" })).toEqual({ sar: SQUARE, fps: 25, duration: 1, h: 120 });
  });

  // Each expected size and SAR was checked against ffmpeg 9.1's showinfo.
  it("scale evaluates plain sizes and stretches the pixel aspect to match", () => {
    expect(after("ffmpeg::scale::v1", { w: "320", h: "240" }, { ...TESTSRC, w: 160, h: 120 })).toEqual(TESTSRC);
    expect(after("ffmpeg::scale::v1", { w: "0", h: "100" })).toEqual({ ...TESTSRC, w: 320, h: 100, sar: ratio(5, 12) });
  });

  it("scale keeps the aspect ratio for -1 and -2, rounding to the multiple", () => {
    expect(after("ffmpeg::scale::v1", { w: "iw/2", h: "-2" })).toEqual({ ...TESTSRC, w: 160, h: 120 });
    expect(after("ffmpeg::scale::v1", { w: "101", h: "-2" })).toEqual({ ...TESTSRC, w: 101, h: 76, sar: ratio(304, 303) });
    expect(after("ffmpeg::scale::v1", { w: "-1", h: "75" })).toEqual({ ...TESTSRC, w: 100, h: 75 });
    expect(after("ffmpeg::scale::v1", { w: "iw/3", h: "-1" })).toEqual({ ...TESTSRC, w: 106, h: 80, sar: ratio(160, 159) });
    expect(after("ffmpeg::scale::v1", { w: "-4", h: "101" })).toEqual({ ...TESTSRC, w: 136, h: 101, sar: ratio(101, 102) });
    expect(after("ffmpeg::scale::v1", { w: "-2", h: "-2" })).toEqual(TESTSRC);
  });

  it("scale gives unknown sizes for an unknown input or expression", () => {
    expect(after("ffmpeg::scale::v1", { w: "iw/2", h: "-2" }, {})).toEqual({});
    expect(after("ffmpeg::scale::v1", { w: "320", h: "-2" }, {})).toEqual({ w: 320 });
    // An unknown width also makes the pixel aspect unknown: the picture may be stretched.
    expect(after("ffmpeg::scale::v1", { w: "trunc(iw/2)", h: "240" })).toEqual({ fps: 25, duration: 1, h: 240 });
  });

  it("concat takes its first segment's picture and the sum of the durations", () => {
    expect(rule("ffmpeg::concat::v1")({}, [TESTSRC, { ...TESTSRC, w: 160, duration: 2 }])).toEqual({ ...TESTSRC, duration: 3 });
    expect(rule("ffmpeg::concat::v1")({}, [TESTSRC, {}])).toEqual({ w: 320, h: 240, sar: SQUARE, fps: 25 });
  });
});

describe("inferStreams", () => {
  it("follows a chain from its source", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::transpose::v1"),
      create("ffmpeg::crop::v1"),
      wire("/testsrc1", "/transpose1"),
      wire("/transpose1", "/crop1"),
    ]);
    const streams = inferStreams(graph, ffmpegTypes, ffmpegStreamRules);
    expect(streams({ node: "/crop1", output: 0 })).toEqual({ ...TESTSRC, w: 120, h: 160 });
  });

  it("follows bypassed nodes through", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::transpose::v1"),
      create("ffmpeg::hflip::v1"),
      wire("/testsrc1", "/transpose1"),
      wire("/transpose1", "/hflip1"),
      bypass("/transpose1"),
    ]);
    const streams = inferStreams(graph, ffmpegTypes, ffmpegStreamRules);
    expect(streams({ node: "/hflip1", output: 0 })).toEqual(TESTSRC);
  });

  it("leaves file inputs, audio, outputs past 0 and unknown types unknown", () => {
    const graph = buildGraph([create("ffmpeg::input::v1"), create("ffmpeg::hflip::v1"), create("ffmpeg::sine::v1"), wire("/input1", "/hflip1")]);
    const streams = inferStreams(graph, ffmpegTypes, ffmpegStreamRules);
    expect(streams({ node: "/hflip1", output: 0 })).toEqual({});
    expect(streams({ node: "/sine1", output: 0 })).toEqual({});
    expect(streams({ node: "/input1", output: 1 })).toEqual({});
    expect(streams({ node: "/missing", output: 0 })).toEqual({});
  });

  it("gives concat its wired segments in order, leaving out one fed nothing", () => {
    const graph = buildGraph([
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::testsrc::v1", { size: "640x480" }),
      create("ffmpeg::concat::v1"),
      wire("/hflip1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      bypass("/hflip1"),
    ]);
    const streams = inferStreams(graph, ffmpegTypes, ffmpegStreamRules);
    expect(streams({ node: "/concat1", output: 0 })).toEqual({ ...TESTSRC, w: 640, h: 480 });
  });
});

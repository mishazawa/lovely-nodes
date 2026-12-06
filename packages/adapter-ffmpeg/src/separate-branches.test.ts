import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, ffmpegGeneratorTypes, ffmpegSequentialTypes } from "./compile.js";
import { formatCommand } from "./format-command.js";
import { ffmpegTypes } from "./node-types.js";
import { separateSequentialBranches } from "./separate-branches.js";
import { ffmpegStreamRules, inferStreams } from "./stream-properties.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { fanOutIntoConcat } from "./test/concat-graphs.js";

const separate = (graph: Graph) =>
  separateSequentialBranches(graph, ffmpegTypes, {
    sequential: ffmpegSequentialTypes,
    generators: ffmpegGeneratorTypes,
    streamsOf: (g) => inferStreams(g, ffmpegTypes, ffmpegStreamRules),
  });

/** Rewrite passes off: the hflips here stand for any filter, so they must not fuse away. */
function commandOf(graph: Graph): string {
  const result = compile(graph, ffmpegTypes, { passes: false });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return formatCommand(result.args);
}

const SOURCE_OPTIONS = "size=320x240:rate=25:duration=1";

/** input1 → scale1 (1920x1080) → fps1 (25) → trim1 (60 s), the file chain the branches share. */
const FILE_CHAIN = [
  create("ffmpeg::input::v1", { file: "in.mp4" }),
  create("ffmpeg::scale::v1", { w: "1920", h: "1080" }),
  create("ffmpeg::fps::v1", { fps: 25 }),
  create("ffmpeg::trim::v1", { start: 0, duration: 60 }),
  wire("/input1", "/scale1"),
  wire("/scale1", "/fps1"),
  wire("/fps1", "/trim1"),
];

describe("compile of segments sharing a source (#55)", () => {
  it("clones the testsrc chain per segment, nested fan-out included, with no split", () => {
    const command = commandOf(fanOutIntoConcat());
    expect(command).not.toContain("split");
    expect(command).toBe(
      "ffmpeg -filter_complex '" +
        `testsrc2@testsrc1=${SOURCE_OPTIONS}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0];[hflip1_o0]hflip@hflip2[hflip2_o0];` +
        `testsrc2@testsrc1_c1=${SOURCE_OPTIONS}[testsrc1_c1_o0];[testsrc1_c1_o0]hflip@hflip3[hflip3_o0];` +
        `testsrc2@testsrc1_c2=${SOURCE_OPTIONS}[testsrc1_c2_o0];[testsrc1_c2_o0]hflip@hflip4_c1[hflip4_c1_o0];` +
        `testsrc2@testsrc1_c3=${SOURCE_OPTIONS}[testsrc1_c3_o0];[testsrc1_c3_o0]hflip@hflip4_c2[hflip4_c2_o0];` +
        "[hflip2_o0][hflip3_o0][hflip4_c1_o0][hflip4_c2_o0]concat@concat1=n=4:v=1:a=0[concat1_o0]' -map '[concat1_o0]' -f null -",
    );
  });

  it("maps the copies back to the nodes they copy, and warns about nothing", () => {
    const result = compile(fanOutIntoConcat(), ffmpegTypes, { passes: false });
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.warnings).toEqual([]);
    expect(result.sourceMap["testsrc2@testsrc1_c2"]).toEqual({ role: "node", node: "/testsrc1", inputs: [] });
    expect(result.sourceMap["hflip@hflip4_c1"]?.node).toBe("/hflip4");
    expect(result.sourceMap["concat@concat1"]?.inputs.map((pad) => [pad.input, pad.node])).toEqual([
      [0, "/hflip2"],
      [1, "/hflip3"],
      [2, "/hflip4"],
      [3, "/hflip4"],
    ]);
  });

  it("keeps the split for a file source and warns, without numbers when sizes are unknown", () => {
    const result = compile(fanOutIntoConcat({ before: [create("ffmpeg::input::v1", { file: "in.mp4" })], source: "/input1" }), ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(formatCommand(result.args)).toContain("[0:v]split@input1_split=3");
    expect(formatCommand(result.args)).toContain("split@hflip4_split=2");
    expect(result.warnings).toEqual([{ type: "split-buffering", path: "/concat1", inputs: [0, 1, 2, 3], sources: ["/input1"] }]);
  });

  it("estimates the buffered memory when the shared file chain fixes size, rate and duration", () => {
    const result = compile(fanOutIntoConcat({ before: FILE_CHAIN, source: "/trim1" }), ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    // Three waiting segments × 1500 frames × 1920·1080·1.5 bytes.
    expect(result.warnings).toEqual([
      {
        type: "split-buffering",
        path: "/concat1",
        inputs: [0, 1, 2, 3],
        sources: ["/input1"],
        estimate: { bytes: 3 * 1500 * 1920 * 1080 * 1.5, w: 1920, h: 1080, duration: 60 },
      },
    ]);
  });
});

describe("separateSequentialBranches", () => {
  it("leaves segments that share nothing alone", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/concat1", 1),
    ]);
    expect(separate(graph)).toEqual({ graph, origins: {}, warnings: [] });
  });

  it("clones a sine shared by aconcat segments", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::volume::v1"),
      create("ffmpeg::aconcat::v1"),
      wire("/sine1", "/aconcat1", 0),
      wire("/sine1", "/volume1"),
      wire("/volume1", "/aconcat1", 1),
      display("/aconcat1"),
    ]);
    const separated = separate(graph);
    expect(separated.origins).toEqual({ "/sine1_c1": "/sine1" });
    expect(separated.warnings).toEqual([]);
    expect(commandOf(graph)).not.toContain("asplit");
  });

  it("only touches sequential consumers: amix still splits", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::amix::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/sine1", "/amix1", 1),
      display("/amix1"),
    ]);
    expect(separate(graph).origins).toEqual({});
    expect(commandOf(graph)).toContain("asplit@sine1_split=2");
  });

  it("clones through a bypassed node, wiring the copy past it", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::vflip::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/vflip1"),
      wire("/vflip1", "/concat1", 0),
      wire("/vflip1", "/hflip1"),
      wire("/hflip1", "/concat1", 1),
      bypass("/vflip1"),
      display("/concat1"),
    ]);
    const separated = separate(graph);
    expect(separated.origins).toEqual({ "/testsrc1_c1": "/testsrc1" });
    expect(separated.graph.wires).toContainEqual({ from: { node: "/testsrc1_c1", output: 0 }, to: { node: "/hflip1", input: 0 } });
  });

  it("warns when the shared part mixes a generator and a file, naming only the file", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::overlay::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::concat::v1"),
      wire("/input1", "/overlay1", 0),
      wire("/testsrc1", "/overlay1", 1),
      wire("/overlay1", "/concat1", 0),
      wire("/overlay1", "/hflip1"),
      wire("/hflip1", "/concat1", 1),
    ]);
    expect(separate(graph).warnings).toEqual([{ type: "split-buffering", path: "/concat1", inputs: [0, 1], sources: ["/input1"] }]);
  });

  it("only groups the segments that share: a separate testsrc stays as it is", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/concat1", 1),
      wire("/testsrc1", "/concat1", 2),
    ]);
    expect(separate(graph).origins).toEqual({ "/testsrc1_c1": "/testsrc1" });
  });

  it("handles a concat nested in another's shared part", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::concat::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      wire("/concat1", "/concat2", 0),
      wire("/concat1", "/concat2", 1),
      display("/concat2"),
    ]);
    const command = commandOf(graph);
    expect(command).not.toContain("split");
    // concat1 is separated first, then copied whole for concat2's second segment.
    expect(separate(graph).origins).toEqual({
      "/testsrc1_c1": "/testsrc1",
      "/testsrc1_c2": "/testsrc1",
      "/testsrc1_c3": "/testsrc1",
      "/concat1_c1": "/concat1",
    });
  });
});

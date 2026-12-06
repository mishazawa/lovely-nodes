import { describe, expect, it } from "vitest";
import { compile, createCompiler } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { ffmpegTypes } from "./node-types.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { ratio } from "./stream-properties.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { cropIntoConcat } from "./test/concat-graphs.js";

const TESTSRC = { w: 320, h: 240, sar: ratio(1, 1), fps: 25, duration: 1 };

/** The ffmpeg compiler without the concat check, so a mismatch reaches the command, and without cloning generators, so it keeps its split. */
const compileUnchecked = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { generators: new Set() });

describe("compile source map", () => {
  it("maps each filter instance to its node and each input pad to the node feeding it", () => {
    const result = compileUnchecked(cropIntoConcat(), ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(Object.keys(result.sourceMap).sort()).toEqual([
      "concat@concat1",
      "crop@crop1",
      "hflip@hflip1",
      "hflip@hflip2",
      "hflip@hflip3",
      "hflip@hflip4",
      "split@testsrc1_split",
      "testsrc2@testsrc1",
    ]);
    expect(result.sourceMap["split@testsrc1_split"]).toEqual({
      role: "split",
      node: "/testsrc1",
      output: 0,
      inputs: [{ input: 0, node: "/testsrc1", output: 0, stream: TESTSRC }],
    });
    expect(result.sourceMap["concat@concat1"]).toEqual({
      role: "node",
      node: "/concat1",
      inputs: [
        { input: 0, node: "/hflip2", output: 0, stream: TESTSRC },
        { input: 1, node: "/hflip3", output: 0, stream: TESTSRC },
        { input: 2, node: "/crop1", output: 0, stream: { ...TESTSRC, w: 160, h: 120 } },
      ],
    });
  });

  it("names every filter of a node's chain after the node", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create("ffmpeg::trim::v1"), wire("/testsrc1", "/trim1"), display("/trim1")]);
    const result = compile(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.args).toContain(
      "testsrc2@testsrc1=size=320x240:rate=25:duration=1[testsrc1_o0];" +
        "[testsrc1_o0]trim@trim1=start=0:duration=0.5,setpts@trim1_setpts=PTS-STARTPTS[trim1_o0]",
    );
    expect(result.sourceMap["setpts@trim1_setpts"]).toEqual({ role: "node", node: "/trim1", inputs: [{ input: 0, node: "/trim1", output: 0, stream: {} }] });
  });

  it("keeps a multi-input's own input numbers when a bypass leaves a wire empty", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::concat::v1"),
      wire("/hflip1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      wire("/testsrc2", "/concat1", 2),
      bypass("/hflip1"),
      display("/concat1"),
    ]);
    const result = compile(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.sourceMap["concat@concat1"]?.inputs.map((pad) => [pad.input, pad.node])).toEqual([
      [1, "/testsrc1"],
      [2, "/testsrc2"],
    ]);
  });

  it("names the split of a file's second output after that output", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::amix::v1"),
      wire("/input1", "/amix1", 0, 1),
      wire("/input1", "/amix1", 1, 1),
      display("/amix1"),
    ]);
    const result = compile(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.sourceMap["asplit@input1_o1_split"]).toEqual(expect.objectContaining({ role: "split", node: "/input1", output: 1 }));
  });

  it("gives identical args for the same graph compiled twice", () => {
    const first = compile(cropIntoConcat({ scaleBack: true }), ffmpegTypes);
    const second = compile(cropIntoConcat({ scaleBack: true }), ffmpegTypes);
    expect(first.ok && second.ok).toBe(true);
    expect(first).toEqual(second);
  });
});

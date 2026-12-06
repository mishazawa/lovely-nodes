import { createRegistry, emptyGraph, loadGraph, unchangedRewrite, type Command, type Graph, type RewritePass } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, createCompiler } from "./compile.js";
import { ffmpegEmitters, optionsFilter } from "./emit.js";
import { formatCommand } from "./format-command.js";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";

/** The default testsrc, as filter instance `name`. */
const source = (name: string): string => `testsrc2@${name}=size=320x240:rate=25:duration=1`;

function commandOf(graph: Graph, target?: string): string | undefined {
  const result = compile(graph, ffmpegTypes, target === undefined ? {} : { target });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return formatCommand(result.args);
}

/** The command for the graph as drawn: rewrite passes off, so transform chains stay unfused. */
function commandAsDrawn(graph: Graph): string | undefined {
  const result = compile(graph, ffmpegTypes, { passes: false });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return formatCommand(result.args);
}

/** testsrc1 → transpose1 → hflip1 → vflip1 */
const chainCommands = [
  create("ffmpeg::testsrc::v1"),
  create("ffmpeg::transpose::v1"),
  create("ffmpeg::hflip::v1"),
  create("ffmpeg::vflip::v1"),
  wire("/testsrc1", "/transpose1"),
  wire("/transpose1", "/hflip1"),
  wire("/hflip1", "/vflip1"),
];

/**
 * A test-only two-input node, so fan-out can reach one target through two branches.
 * None of the six stage 1 types has two inputs.
 */
const stackTypes = createRegistry([
  ...ffmpegNodeTypes,
  { type: "test::stack::v1", inputs: [{ accepts: ["video"] }, { accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
]);
const compileWithStack = createCompiler({ ...ffmpegEmitters, "test::stack::v1": optionsFilter("hstack", []) });

describe("compile golden commands", () => {
  it("compiles a linear chain up to the display node", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1")]);
    expect(commandAsDrawn(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]transpose@transpose1=dir=clock[transpose1_o0];` +
        `[transpose1_o0]hflip@hflip1[hflip1_o0];[hflip1_o0]vflip@vflip1[vflip1_o0]' -map '[vflip1_o0]' -f null -`,
    );
  });

  it("compiles only up to a mid-chain display node", () => {
    const graph = buildGraph([...chainCommands, display("/hflip1")]);
    expect(commandAsDrawn(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]transpose@transpose1=dir=clock[transpose1_o0];` +
        `[transpose1_o0]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("passes a bypassed node's input through", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1"), bypass("/hflip1")]);
    expect(commandAsDrawn(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]transpose@transpose1=dir=clock[transpose1_o0];` +
        `[transpose1_o0]vflip@vflip1[vflip1_o0]' -map '[vflip1_o0]' -f null -`,
    );
  });

  it("compiles video through a bypassed audio node (bypass is a pass-through, ADR 0016)", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::amix::v1"),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/amix1"),
      wire("/amix1", "/vflip1"),
      display("/vflip1"),
      bypass("/amix1"),
    ]);
    expect(commandAsDrawn(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0];` +
        `[hflip1_o0]vflip@vflip1[vflip1_o0]' -map '[vflip1_o0]' -f null -`,
    );
  });

  it("writes an output target's file", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' out.mp4`,
    );
  });

  it("sends a bypassed output target's input to the sink instead of writing", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
      bypass("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("inserts split=N for fan-out, branches in consumer path order", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("ffmpeg::vflip::v1"),
        create("test::stack::v1"),
        wire("/testsrc1", "/hflip1"),
        wire("/testsrc1", "/vflip1"),
        // vflip feeds input 0, so it is emitted first; its branch is still _s1 (path order).
        wire("/vflip1", "/stack1", 0),
        wire("/hflip1", "/stack1", 1),
        display("/stack1"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]split@testsrc1_split=2[testsrc1_o0_s0][testsrc1_o0_s1];` +
        `[testsrc1_o0_s1]vflip@vflip1[vflip1_o0];[testsrc1_o0_s0]hflip@hflip1[hflip1_o0];[vflip1_o0][hflip1_o0]hstack@stack1[stack1_o0]' ` +
        `-map '[stack1_o0]' -f null -`,
    );
  });

  it("reads a file input with -i and refers to it as [N:v]", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/input1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe("ffmpeg -i in.mp4 -filter_complex '[0:v]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' out.mp4");
  });
});

describe("compile golden commands for stage 2 video nodes", () => {
  /** testsrc1 → one node of `nodeType` (default parms), displayed. */
  function singleStep(nodeType: string, name: string): string | undefined {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create(nodeType), wire("/testsrc1", `/${name}`), display(`/${name}`)]);
    return commandOf(graph);
  }

  it.each([
    ["ffmpeg::scale::v1", "scale1", "scale@scale1=w=iw/2:h=-2"],
    ["ffmpeg::crop::v1", "crop1", "crop@crop1=w=iw/2:h=ih/2:x=(iw-ow)/2:y=(ih-oh)/2"],
    ["ffmpeg::trim::v1", "trim1", "trim@trim1=start=0:duration=0.5,setpts@trim1_setpts=PTS-STARTPTS"],
    ["ffmpeg::fps::v1", "fps1", "fps@fps1=fps=10"],
    ["ffmpeg::drawtext::v1", "drawtext1", "drawtext@drawtext1=text=lovely-nodes:x=10:y=10:fontsize=24:fontcolor=white"],
  ])("compiles %s with its default parms", (nodeType, name, filter) => {
    expect(singleStep(nodeType, name)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]${filter}[${name}_o0]' -map '[${name}_o0]' -f null -`,
    );
  });

  it("shell-quotes drawtext text with a single quote in it", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::drawtext::v1", { text: "it's" }),
      wire("/testsrc1", "/drawtext1"),
      display("/drawtext1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]drawtext@drawtext1=text=it\\\\\\'\\''s:x=10:y=10:fontsize=24:fontcolor=white[drawtext1_o0]' ` +
        `-map '[drawtext1_o0]' -f null -`,
    );
  });

  it("overlays a second source on the first, main into input 0", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { size: "160x120" }),
      create("ffmpeg::overlay::v1", { x: "W-w-10", y: "10" }),
      wire("/testsrc1", "/overlay1", 0),
      wire("/testsrc2", "/overlay1", 1),
      display("/overlay1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];testsrc2@testsrc2=size=160x120:rate=25:duration=1[testsrc2_o0];` +
        `[testsrc1_o0][testsrc2_o0]overlay@overlay1=x=W-w-10:y=10[overlay1_o0]' -map '[overlay1_o0]' -f null -`,
    );
  });

  it("splits one source fanned out into both overlay inputs", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::scale::v1", { w: "iw/4", h: "-2" }),
      create("ffmpeg::overlay::v1"),
      wire("/testsrc1", "/overlay1", 0),
      wire("/testsrc1", "/scale1"),
      wire("/scale1", "/overlay1", 1),
      display("/overlay1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]split@testsrc1_split=2[testsrc1_o0_s0][testsrc1_o0_s1];` +
        `[testsrc1_o0_s1]scale@scale1=w=iw/4:h=-2[scale1_o0];[testsrc1_o0_s0][scale1_o0]overlay@overlay1=x=10:y=10[overlay1_o0]' ` +
        `-map '[overlay1_o0]' -f null -`,
    );
  });

  it("reports an overlay with no overlay input", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create("ffmpeg::overlay::v1"), wire("/testsrc1", "/overlay1", 0), display("/overlay1")]);
    expect(compile(graph, ffmpegTypes)).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/overlay1", input: 1 }],
    });
  });
});

describe("compile golden commands for audio", () => {
  const sineSource = (name: string): string => `sine@${name}=frequency=440:duration=1:sample_rate=44100`;
  const VIDEO = 0;
  const AUDIO = 1;

  /**
   * A test-only node with two audio inputs, so an audio fan-out can reach one target
   * through two branches before amix exists.
   */
  const amergeTypes = createRegistry([
    ...ffmpegNodeTypes,
    { type: "test::amerge::v1", inputs: [{ accepts: ["audio"] }, { accepts: ["audio"] }], outputs: [{ type: "audio" }], parms: [] },
  ]);
  const compileWithAmerge = createCompiler({ ...ffmpegEmitters, "test::amerge::v1": optionsFilter("amerge", []) });

  it("maps video and audio into an output, one -map each, video first", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::volume::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/sine1", "/volume1"),
      wire("/volume1", "/output1", AUDIO),
      wire("/testsrc1", "/output1", VIDEO),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];${sineSource("sine1")}[sine1_o0];[sine1_o0]volume@volume1=volume=0.5[volume1_o0]' ` +
        `-map '[testsrc1_o0]' -map '[volume1_o0]' out.mp4`,
    );
  });

  it("writes an audio-only output", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::output::v1", { file: "out.wav" }),
      wire("/sine1", "/output1", AUDIO),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe(`ffmpeg -filter_complex '${sineSource("sine1")}[sine1_o0]' -map '[sine1_o0]' out.wav`);
  });

  it("reads both streams of a file input through one -i", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::volume::v1", { volume: "2" }),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/input1", "/hflip1", 0, VIDEO),
      wire("/input1", "/volume1", 0, AUDIO),
      wire("/hflip1", "/output1", VIDEO),
      wire("/volume1", "/output1", AUDIO),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      "ffmpeg -i in.mp4 -filter_complex '[0:v]hflip@hflip1[hflip1_o0];[0:a]volume@volume1=volume=2[volume1_o0]' " +
        "-map '[hflip1_o0]' -map '[volume1_o0]' out.mp4",
    );
  });

  it("maps a file input's streams directly when there are no filters", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::output::v1", { file: "out.mkv" }),
      wire("/input1", "/output1", VIDEO, VIDEO),
      wire("/input1", "/output1", AUDIO, AUDIO),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe("ffmpeg -i in.mp4 -map 0:v -map 0:a out.mkv");
  });

  it("compiles only audio to the sink when an audio node is displayed", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::volume::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::output::v1"),
      wire("/sine1", "/volume1"),
      wire("/volume1", "/output1", AUDIO),
      wire("/testsrc1", "/output1", VIDEO),
      display("/volume1"),
    ]);
    expect(commandOf(graph)).toBe(`ffmpeg -filter_complex '${sineSource("sine1")}[sine1_o0];[sine1_o0]volume@volume1=volume=0.5[volume1_o0]' -map '[volume1_o0]' -f null -`);
  });

  it("sends every wired input of a bypassed output target to the sink", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::sine::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/testsrc1", "/output1", VIDEO),
      wire("/sine1", "/output1", AUDIO),
      display("/output1"),
      bypass("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];${sineSource("sine1")}[sine1_o0]' -map '[testsrc1_o0]' -map '[sine1_o0]' -f null -`,
    );
  });

  it("inserts asplit=N for a fanned-out audio output", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::sine::v1"),
        create("ffmpeg::volume::v1", { volume: "0.5" }),
        create("ffmpeg::volume::v1", { volume: "2" }),
        create("test::amerge::v1"),
        wire("/sine1", "/volume1"),
        wire("/sine1", "/volume2"),
        wire("/volume1", "/amerge1", 0),
        wire("/volume2", "/amerge1", 1),
        display("/amerge1"),
      ],
      amergeTypes,
    );
    const result = compileWithAmerge(graph, amergeTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${sineSource("sine1")}[sine1_o0];[sine1_o0]asplit@sine1_split=2[sine1_o0_s0][sine1_o0_s1];` +
        `[sine1_o0_s0]volume@volume1=volume=0.5[volume1_o0];[sine1_o0_s1]volume@volume2=volume=2[volume2_o0];` +
        `[volume1_o0][volume2_o0]amerge@amerge1[amerge1_o0]' -map '[amerge1_o0]' -f null -`,
    );
  });

  it("inserts asplit for a file input's audio fanned out", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::input::v1", { file: "in.mp4" }),
        create("test::amerge::v1"),
        wire("/input1", "/amerge1", 0, AUDIO),
        wire("/input1", "/amerge1", 1, AUDIO),
        display("/amerge1"),
      ],
      amergeTypes,
    );
    const result = compileWithAmerge(graph, amergeTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -i in.mp4 -filter_complex '[0:a]asplit@input1_o1_split=2[input1_o1_s0][input1_o1_s1];" +
        "[input1_o1_s0][input1_o1_s1]amerge@amerge1[amerge1_o0]' -map '[amerge1_o0]' -f null -",
    );
  });

  it("reports an output with no input wired", () => {
    const graph = buildGraph([create("ffmpeg::output::v1")]);
    expect(compile(graph, ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/output1" }] });
  });

  it("reports audio wired into the output's video input", () => {
    const graph = buildGraph([create("ffmpeg::sine::v1"), create("ffmpeg::output::v1"), wire("/sine1", "/output1", VIDEO), display("/output1")]);
    expect(compile(graph, ffmpegTypes)).toEqual({
      ok: false,
      problems: [
        {
          type: "port-type-mismatch",
          path: "/output1",
          input: VIDEO,
          from: { node: "/sine1", output: 0 },
          portType: "audio",
          accepts: ["video"],
        },
      ],
    });
  });
});

describe("compile golden commands for multi-input nodes", () => {
  const sine = (frequency: number, name: string): string => `sine@${name}=frequency=${String(frequency)}:duration=1:sample_rate=44100`;
  const reorder = (node: string, from: number, to: number): Command => ({ type: "wire/reorder", node, from, to });

  it("mixes two sines with amix=inputs=2, wires in multi-input order", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::amix::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/sine2", "/amix1", 1),
      display("/amix1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];${sine(660, "sine2")}[sine2_o0];` +
        `[sine1_o0][sine2_o0]amix@amix1=inputs=2:duration=longest:normalize=1[amix1_o0]' -map '[amix1_o0]' -f null -`,
    );
  });

  it("mixes three sines with amix=inputs=3 and its parms", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::sine::v1", { frequency: 880 }),
      create("ffmpeg::amix::v1", { duration: "first", normalize: false }),
      wire("/sine1", "/amix1", 0),
      wire("/sine2", "/amix1", 1),
      wire("/sine3", "/amix1", 2),
      display("/amix1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];${sine(660, "sine2")}[sine2_o0];${sine(880, "sine3")}[sine3_o0];` +
        `[sine1_o0][sine2_o0][sine3_o0]amix@amix1=inputs=3:duration=first:normalize=0[amix1_o0]' -map '[amix1_o0]' -f null -`,
    );
  });

  it("concatenates two testsrc clips with concat=n=2:v=1:a=0", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { duration: 2 }),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/concat1", 1),
      display("/concat1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];testsrc2@testsrc2=size=320x240:rate=25:duration=2[testsrc2_o0];` +
        `[testsrc1_o0][testsrc2_o0]concat@concat1=n=2:v=1:a=0[concat1_o0]' -map '[concat1_o0]' -f null -`,
    );
  });

  it("concatenates audio with aconcat as concat=n=N:v=0:a=1", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::aconcat::v1"),
      wire("/sine1", "/aconcat1", 0),
      wire("/sine2", "/aconcat1", 1),
      display("/aconcat1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];${sine(660, "sine2")}[sine2_o0];` +
        `[sine1_o0][sine2_o0]concat@aconcat1=n=2:v=0:a=1[aconcat1_o0]' -map '[aconcat1_o0]' -f null -`,
    );
  });

  it("emits the wires in their new order after a reorder", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::sine::v1", { frequency: 880 }),
      create("ffmpeg::aconcat::v1"),
      wire("/sine1", "/aconcat1", 0),
      wire("/sine2", "/aconcat1", 1),
      wire("/sine3", "/aconcat1", 2),
      reorder("/aconcat1", 2, 0),
      display("/aconcat1"),
    ]);
    // Sources are emitted in the (new) input order too: sine3 now feeds input 0.
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(880, "sine3")}[sine3_o0];${sine(440, "sine1")}[sine1_o0];${sine(660, "sine2")}[sine2_o0];` +
        `[sine3_o0][sine1_o0][sine2_o0]concat@aconcat1=n=3:v=0:a=1[aconcat1_o0]' -map '[aconcat1_o0]' -f null -`,
    );
  });

  it("gives each later concat segment its own copy of a shared testsrc instead of a split (#55)", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/concat1", 1),
      display("/concat1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];${source("testsrc1_c1")}[testsrc1_c1_o0];` +
        `[testsrc1_c1_o0]hflip@hflip1[hflip1_o0];[testsrc1_o0][hflip1_o0]concat@concat1=n=2:v=1:a=0[concat1_o0]' -map '[concat1_o0]' -f null -`,
    );
  });

  it("splits a file fanned out into a concat", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::concat::v1"),
      wire("/input1", "/concat1", 0),
      wire("/input1", "/hflip1"),
      wire("/hflip1", "/concat1", 1),
      display("/concat1"),
    ]);
    // Branches go to consumers in path order: /concat1 before /hflip1.
    expect(commandOf(graph)).toBe(
      "ffmpeg -i in.mp4 -filter_complex '[0:v]split@input1_split=2[input1_o0_s0][input1_o0_s1];" +
        "[input1_o0_s1]hflip@hflip1[hflip1_o0];[input1_o0_s0][hflip1_o0]concat@concat1=n=2:v=1:a=0[concat1_o0]' -map '[concat1_o0]' -f null -",
    );
  });

  it("splits one sine fanned out twice into the same amix", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::amix::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/sine1", "/amix1", 1),
      display("/amix1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];[sine1_o0]asplit@sine1_split=2[sine1_o0_s0][sine1_o0_s1];` +
        `[sine1_o0_s0][sine1_o0_s1]amix@amix1=inputs=2:duration=longest:normalize=1[amix1_o0]' -map '[amix1_o0]' -f null -`,
    );
  });

  it("forwards input 0 of a bypassed amix", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::amix::v1"),
      create("ffmpeg::volume::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/sine2", "/amix1", 1),
      wire("/amix1", "/volume1"),
      bypass("/amix1"),
      display("/volume1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];[sine1_o0]volume@volume1=volume=0.5[volume1_o0]' -map '[volume1_o0]' -f null -`,
    );
  });

  it("counts only wires that receive a stream: one fed nothing through a bypass is left out of N", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1", { frequency: 440 }),
      create("ffmpeg::volume::v1"),
      create("ffmpeg::sine::v1", { frequency: 660 }),
      create("ffmpeg::amix::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/volume1", "/amix1", 1),
      wire("/sine2", "/amix1", 2),
      bypass("/volume1"),
      display("/amix1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${sine(440, "sine1")}[sine1_o0];${sine(660, "sine2")}[sine2_o0];` +
        `[sine1_o0][sine2_o0]amix@amix1=inputs=2:duration=longest:normalize=1[amix1_o0]' -map '[amix1_o0]' -f null -`,
    );
  });

  it("reports an amix with no wires", () => {
    const graph = buildGraph([create("ffmpeg::amix::v1"), display("/amix1")]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.map((problem) => problem.type)).toEqual(["too-few-inputs"]);
  });
});

describe("graphs saved before audio", () => {
  // A stage 1 document: input and output had one video port each, so only port 0 is used.
  const stage1Document = {
    format: "lovely-nodes",
    version: 1,
    nodes: {
      "/hflip1": { type: "ffmpeg::hflip::v1", parms: {} },
      "/input1": { type: "ffmpeg::input::v1", parms: { file: "in.mp4" } },
      "/output1": { type: "ffmpeg::output::v1", parms: { file: "out.mp4" }, flags: { display: true } },
    },
    wires: [
      { from: { node: "/input1", output: 0 }, to: { node: "/hflip1", input: 0 } },
      { from: { node: "/hflip1", output: 0 }, to: { node: "/output1", input: 0 } },
    ],
  };

  it("still load and compile to the same command", () => {
    const loaded = loadGraph(stage1Document, ffmpegTypes);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.errors));
    expect(commandOf(loaded.graph)).toBe("ffmpeg -i in.mp4 -filter_complex '[0:v]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' out.mp4");
  });
});

describe("compile details", () => {
  it("sends the result to the given sink", () => {
    const graph = buildGraph([...chainCommands]);
    const result = compile(graph, ffmpegTypes, { target: "/hflip1", sink: ["-f", "md5", "-"] });
    expect(result.ok && result.args.slice(-3)).toEqual(["-f", "md5", "-"]);
  });

  it("has exactly one -map for a single result", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1")]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok && result.args.filter((arg) => arg === "-map")).toEqual(["-map"]);
  });

  it("does not split for consumers outside the target's upstream", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/testsrc1", "/vflip1"),
    ]);
    expect(commandOf(graph, "/hflip1")).toBe(
      `ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("maps a file input directly when there are no filters", () => {
    const graph = buildGraph([create("ffmpeg::input::v1", { file: "in.mp4" })]);
    expect(commandOf(graph)).toBe("ffmpeg -i in.mp4 -map 0:v -f null -");
  });

  it("numbers file inputs in the order they are reached and splits a fanned-out input", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::input::v1", { file: "a.mp4" }),
        create("ffmpeg::input::v1", { file: "b.mp4" }),
        create("test::stack::v1"),
        create("test::stack::v1"),
        wire("/input2", "/stack1", 0),
        wire("/input1", "/stack1", 1),
        wire("/stack1", "/stack2", 0),
        wire("/input1", "/stack2", 1),
        display("/stack2"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -i b.mp4 -i a.mp4 -filter_complex '[1:v]split@input1_split=2[input1_o0_s0][input1_o0_s1];" +
        "[0:v][input1_o0_s0]hstack@stack1[stack1_o0];[stack1_o0][input1_o0_s1]hstack@stack2[stack2_o0]' -map '[stack2_o0]' -f null -",
    );
  });

  it("follows only a bypassed target.s input 0", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("test::stack::v1"),
        wire("/testsrc1", "/stack1", 0),
        wire("/testsrc1", "/hflip1"),
        wire("/hflip1", "/stack1", 1),
        display("/stack1"),
        bypass("/stack1"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    // stack1 is bypassed, so its input 0 (testsrc1) is the result; hflip1 is not on that path.
    expect(result.ok && formatCommand(result.args)).toBe(`ffmpeg -filter_complex '${source("testsrc1")}[testsrc1_o0]' -map '[testsrc1_o0]' -f null -`);
  });

  it("runs the rewrite passes on the upstream subgraph before emit", () => {
    const seen: string[][] = [];
    const record: RewritePass = {
      name: "record",
      run: (graph) => {
        seen.push(Object.keys(graph.nodes).sort());
        return unchangedRewrite(graph);
      },
    };
    const compileWithPass = createCompiler(ffmpegEmitters, [record]);
    const graph = buildGraph([...chainCommands]);
    compileWithPass(graph, ffmpegTypes, { target: "/transpose1" });
    expect(seen).toEqual([["/testsrc1", "/transpose1"]]);
  });
});

describe("compile problems", () => {
  it("reports a missing target", () => {
    expect(compile(emptyGraph(), ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "no-target" }] });
    expect(compile(buildGraph(chainCommands), ffmpegTypes, { target: "/nope" })).toEqual({
      ok: false,
      problems: [{ type: "path-not-found", path: "/nope" }],
    });
  });

  it("reports an empty required input", () => {
    const graph = buildGraph([create("ffmpeg::hflip::v1")]);
    expect(compile(graph, ffmpegTypes, { target: "/hflip1" })).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/hflip1", input: 0 }],
    });
  });

  it("reports an empty input on the consumer of a bypassed node with nothing upstream", () => {
    const graph = buildGraph([create("ffmpeg::hflip::v1"), create("ffmpeg::vflip::v1"), wire("/hflip1", "/vflip1"), bypass("/hflip1")]);
    expect(compile(graph, ffmpegTypes, { target: "/vflip1" })).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/vflip1", input: 0 }],
    });
  });

  it("reports a bypassed target that forwards nothing", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), bypass("/testsrc1")]);
    expect(compile(graph, ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/testsrc1" }] });
  });

  it("ignores problems in other branches", () => {
    const graph = buildGraph([...chainCommands, create("ffmpeg::hflip::v1"), display("/hflip1")]);
    expect(compile(graph, ffmpegTypes).ok).toBe(true);
    expect(compile(graph, ffmpegTypes, { target: "/hflip2" }).ok).toBe(false);
  });

  it("reports a menu token transpose does not know", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create("ffmpeg::transpose::v1", { dir: "upside" }), wire("/testsrc1", "/transpose1")]);
    expect(compile(graph, ffmpegTypes, { target: "/transpose1" })).toEqual({
      ok: false,
      problems: [
        {
          type: "invalid-menu-token",
          path: "/transpose1",
          parm: "dir",
          value: "upside",
          menuItems: ["clock", "cclock", "clock_flip", "cclock_flip"],
        },
      ],
    });
  });

  it("reports a node whose type is unknown", () => {
    const graph: Graph = { nodes: { "/odd1": { type: "ffmpeg::odd::v1", parms: {}, flags: {} } }, wires: [] };
    expect(compile(graph, ffmpegTypes, { target: "/odd1" })).toEqual({
      ok: false,
      problems: [{ type: "unknown-node-type", path: "/odd1", nodeType: "ffmpeg::odd::v1" }],
    });
  });

  it("reports a node type that has no emitter", () => {
    const types = { ...ffmpegTypes, "ffmpeg::mute::v1": { type: "ffmpeg::mute::v1", inputs: [], outputs: [{ type: "video" }], parms: [] } };
    const graph: Graph = {
      nodes: {
        "/mute1": { type: "ffmpeg::mute::v1", parms: {}, flags: {} },
        "/hflip1": { type: "ffmpeg::hflip::v1", parms: {}, flags: {} },
      },
      wires: [{ from: { node: "/mute1", output: 0 }, to: { node: "/hflip1", input: 0 } }],
    };
    expect(compile(graph, types, { target: "/mute1" })).toEqual({
      ok: false,
      problems: [{ type: "no-emitter", path: "/mute1", nodeType: "ffmpeg::mute::v1" }],
    });
    expect(compile(graph, types, { target: "/hflip1" })).toEqual({
      ok: false,
      problems: [{ type: "no-emitter", path: "/mute1", nodeType: "ffmpeg::mute::v1" }],
    });
  });

  it("reports a loop instead of walking forever", () => {
    const graph: Graph = {
      nodes: {
        "/a": { type: "ffmpeg::hflip::v1", parms: {}, flags: {} },
        "/b": { type: "ffmpeg::hflip::v1", parms: {}, flags: {} },
      },
      wires: [
        { from: { node: "/b", output: 0 }, to: { node: "/a", input: 0 } },
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
      ],
    };
    expect(compile(graph, ffmpegTypes, { target: "/b" })).toEqual({ ok: false, problems: [{ type: "loop", path: "/b" }] });
  });
});

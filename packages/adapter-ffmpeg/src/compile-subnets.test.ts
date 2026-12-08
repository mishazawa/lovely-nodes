import {
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  SUBNET_TYPE,
  composeRewrites,
  coreNodeTypes,
  createRegistry,
  findChains,
  replaceChain,
  unchangedRewrite,
  type Command,
  type Graph,
  type ParmValue,
  type Rewrite,
  type RewritePass,
} from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, createCompiler } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { explainFfmpegError } from "./explain-ffmpeg-error.js";
import { ffmpegNodeTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";

const types = createRegistry([...coreNodeTypes, ...ffmpegNodeTypes]);
const SOURCE = "testsrc2@testsrc1=size=320x240:rate=25:duration=1";

function createIn(parent: string, nodeType: string, name: string, parms: Readonly<Record<string, ParmValue>> = {}): Command {
  return { type: "node/create", nodeType, parent, name, parms };
}

function build(commands: readonly Command[]): Graph {
  return buildGraph(commands, types);
}

/** testsrc1 → hflip1 → vflip1, displaying vflip1. */
const flatChain = (): Graph =>
  build([
    create("ffmpeg::testsrc::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::vflip::v1"),
    wire("/testsrc1", "/hflip1"),
    wire("/hflip1", "/vflip1"),
    display("/vflip1"),
  ]);

/** The same chain with hflip1 inside `/sub1`: testsrc1 → sub1[in1 → hflip1 → out1] → vflip1. */
const splitChain = (): Graph =>
  build([
    create("ffmpeg::testsrc::v1"),
    createIn("/", SUBNET_TYPE, "sub1"),
    createIn("/sub1", SUBNET_INPUT_TYPE, "in1", { input: 1 }),
    createIn("/sub1", "ffmpeg::hflip::v1", "hflip1"),
    createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
    create("ffmpeg::vflip::v1"),
    wire("/testsrc1", "/sub1"),
    wire("/sub1/in1", "/sub1/hflip1"),
    wire("/sub1/hflip1", "/sub1/out1"),
    wire("/sub1", "/vflip1"),
    display("/vflip1"),
  ]);

/** Not real D4 maths: an hflip/vflip run of two or more becomes one transpose, to show a pass crossing a former boundary. */
const flipsToTranspose: RewritePass = {
  name: "flips-to-transpose",
  run: (graph: Graph) => {
    let rewrite: Rewrite = unchangedRewrite(graph);
    const flips = new Set(["ffmpeg::hflip::v1", "ffmpeg::vflip::v1"]);
    for (const chain of findChains(graph, (node) => flips.has(node.type))) {
      if (chain.length < 2) continue;
      rewrite = composeRewrites(rewrite, replaceChain(rewrite.graph, chain, [{ type: "ffmpeg::transpose::v1", parms: { dir: "clock" }, flags: {} }]));
    }
    return rewrite;
  },
};

describe("compile across subnets", () => {
  it("compiles a chain split across a subnet boundary like the flat chain, naming the nested node by its path", () => {
    const flat = compile(flatChain(), types);
    const split = compile(splitChain(), types);
    expect(flat.ok && flat.args[1]).toBe(`${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0];[hflip1_o0]vflip@vflip1[vflip1_o0]`);
    expect(split.ok && split.args).toEqual([
      "-filter_complex",
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@sub1.hflip1[sub1.hflip1_o0];[sub1.hflip1_o0]vflip@vflip1[vflip1_o0]`,
      "-map",
      "[vflip1_o0]",
      "-f",
      "null",
      "-",
    ]);
    expect(split.ok && split.sourceMap["hflip@sub1.hflip1"]?.node).toBe("/sub1/hflip1");
    expect(split.ok && split.sourceMap["vflip@vflip1"]?.inputs[0]?.node).toBe("/sub1/hflip1");
  });

  it("lets a rewrite pass fold a chain across the former boundary, keeping the user's nodes as origins", () => {
    const result = createCompiler(ffmpegEmitters, [flipsToTranspose])(splitChain(), types);
    expect(result.ok && result.args[1]).toBe(`${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@sub1.hflip1_fused=dir=clock[sub1.hflip1_fused_o0]`);
    expect(result.ok && result.sourceMap["transpose@sub1.hflip1_fused"]?.origins).toEqual(["/sub1/hflip1", "/vflip1"]);
  });

  it("crosses subnets nested two deep", () => {
    // testsrc1 → outer[in1 → inner[in1 → hflip1 → out1] → out1] → vflip1
    const graph = build([
      create("ffmpeg::testsrc::v1"),
      createIn("/", SUBNET_TYPE, "outer"),
      createIn("/outer", SUBNET_INPUT_TYPE, "in1", { input: 1 }),
      createIn("/outer", SUBNET_TYPE, "inner"),
      createIn("/outer/inner", SUBNET_INPUT_TYPE, "in1", { input: 1 }),
      createIn("/outer/inner", "ffmpeg::hflip::v1", "hflip1"),
      createIn("/outer/inner", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
      createIn("/outer", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/outer"),
      wire("/outer/in1", "/outer/inner"),
      wire("/outer/inner/in1", "/outer/inner/hflip1"),
      wire("/outer/inner/hflip1", "/outer/inner/out1"),
      wire("/outer/inner", "/outer/out1"),
      wire("/outer", "/vflip1"),
      display("/vflip1"),
    ]);
    const result = compile(graph, types);
    expect(result.ok && result.args[1]).toBe(
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@outer.inner.hflip1[outer.inner.hflip1_o0];[outer.inner.hflip1_o0]vflip@vflip1[vflip1_o0]`,
    );
  });

  it("compiles what feeds a subnet target's output", () => {
    const result = compile(splitChain(), types, { target: "/sub1" });
    expect(result.ok && result.args).toEqual([
      "-filter_complex",
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@sub1.hflip1[sub1.hflip1_o0]`,
      "-map",
      "[sub1.hflip1_o0]",
      "-f",
      "null",
      "-",
    ]);
  });

  it("compiles a target inside a subnet that reads a subnet input with what feeds that input from outside", () => {
    const result = compile(splitChain(), types, { target: "/sub1/hflip1" });
    expect(result.ok && result.args).toEqual([
      "-filter_complex",
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@sub1.hflip1[sub1.hflip1_o0]`,
      "-map",
      "[sub1.hflip1_o0]",
      "-f",
      "null",
      "-",
    ]);
  });

  it("compiles a subnet_output target (the display node inside a subnet) as what is wired into it", () => {
    expect(compile(splitChain(), types, { target: "/sub1/out1" })).toEqual(compile(splitChain(), types, { target: "/sub1" }));
    const unwired = build([createIn("/", SUBNET_TYPE, "sub1"), createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1", { output: 1 })]);
    expect(compile(unwired, types, { target: "/sub1/out1" })).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/sub1/out1" }] });
  });

  it("compiles a subnet target whose output is another output than 0 of the node inside", () => {
    // sub1[input1 (file); input1 audio → out1]
    const graph = build([
      createIn("/", SUBNET_TYPE, "sub1"),
      createIn("/sub1", "ffmpeg::input::v1", "input1", { file: "in.mp4" }),
      createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
      wire("/sub1/input1", "/sub1/out1", 0, 1),
    ]);
    const result = compile(graph, types, { target: "/sub1" });
    expect(result.ok && result.args).toEqual(["-i", "in.mp4", "-map", "0:a", "-f", "null", "-"]);
  });

  it("has nothing to compile for a subnet target whose output leads to nothing", () => {
    const graph = build([createIn("/", SUBNET_TYPE, "sub1")]);
    expect(compile(graph, types, { target: "/sub1" })).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/sub1" }] });
  });

  it("picks each subnet output's own inside, so a broken output nothing reads does not block", () => {
    // sub1 (2 outputs): in1 → hflip1 → out1; vflip1 (input empty) → out2. Only output 1 is read.
    const graph = build([
      create("ffmpeg::testsrc::v1"),
      createIn("/", SUBNET_TYPE, "sub1", { outputs: 2 }),
      createIn("/sub1", SUBNET_INPUT_TYPE, "in1", { input: 1 }),
      createIn("/sub1", "ffmpeg::hflip::v1", "hflip1"),
      createIn("/sub1", "ffmpeg::vflip::v1", "vflip1"),
      createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
      createIn("/sub1", SUBNET_OUTPUT_TYPE, "out2", { output: 2 }),
      create("ffmpeg::scale::v1"),
      wire("/testsrc1", "/sub1"),
      wire("/sub1/in1", "/sub1/hflip1"),
      wire("/sub1/hflip1", "/sub1/out1"),
      wire("/sub1/vflip1", "/sub1/out2"),
      wire("/sub1", "/scale1"),
      display("/scale1"),
    ]);
    const result = compile(graph, types);
    expect(result.ok).toBe(true);
    expect(result.ok && result.args[1]).toContain("hflip@sub1.hflip1");
    expect(result.ok && result.args[1]).not.toContain("vflip");

    const readsBroken = build([
      create("ffmpeg::testsrc::v1"),
      createIn("/", SUBNET_TYPE, "sub1", { outputs: 2 }),
      createIn("/sub1", "ffmpeg::vflip::v1", "vflip1"),
      createIn("/sub1", SUBNET_OUTPUT_TYPE, "out2", { output: 2 }),
      create("ffmpeg::scale::v1"),
      wire("/sub1/vflip1", "/sub1/out2"),
      wire("/sub1", "/scale1", 0, 1),
      display("/scale1"),
    ]);
    const failed = compile(readsBroken, types);
    expect(failed.ok === false && failed.problems).toEqual([{ type: "empty-input", path: "/sub1/vflip1", input: 0 }]);
  });

  it("reports an input fed by an unwired subnet input as validate does", () => {
    // sub1[in1 → hflip1 → out1] with nothing wired into sub1's input 1.
    const graph = build([
      createIn("/", SUBNET_TYPE, "sub1"),
      createIn("/sub1", SUBNET_INPUT_TYPE, "in1", { input: 1 }),
      createIn("/sub1", "ffmpeg::hflip::v1", "hflip1"),
      createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1", { output: 1 }),
      create("ffmpeg::vflip::v1"),
      wire("/sub1/in1", "/sub1/hflip1"),
      wire("/sub1/hflip1", "/sub1/out1"),
      wire("/sub1", "/vflip1"),
      display("/vflip1"),
    ]);
    const result = compile(graph, types);
    expect(result.ok === false && result.problems).toEqual([{ type: "empty-input", path: "/sub1/hflip1", input: 0 }]);
  });

  it("explains an ffmpeg error from a nested filter by the node's path", () => {
    const compiled = compile(splitChain(), types);
    const stderr = "[hflip@sub1.hflip1 @ 0x6000012c4000] Something broke on hflip@sub1.hflip1.";
    expect(explainFfmpegError(stderr, compiled)).toEqual(["/sub1/hflip1: Something broke on /sub1/hflip1."]);
  });
});

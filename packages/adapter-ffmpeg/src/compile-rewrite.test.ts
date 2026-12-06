import {
  composeRewrites,
  findChains,
  replaceChain,
  unchangedRewrite,
  type Graph,
  type GraphNode,
  type Rewrite,
  type RewritePass,
} from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createCompiler } from "./compile.js";
import { ffmpegEmitters } from "./emit.js";
import { explainFfmpegError } from "./explain-ffmpeg-error.js";
import { formatCommand } from "./format-command.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";

const SOURCE = "testsrc2@testsrc1=size=320x240:rate=25:duration=1";

/** A test pass: every chain of `types` longer than `minLength` becomes what `fold` gives for it. */
function chainPass(name: string, types: ReadonlySet<string>, fold: (chain: readonly GraphNode[]) => GraphNode[], minLength = 1): RewritePass {
  return {
    name,
    run: (graph: Graph) => {
      let rewrite: Rewrite = unchangedRewrite(graph);
      for (const chain of findChains(graph, (node) => types.has(node.type))) {
        if (chain.length <= minLength) continue;
        const nodes = chain.flatMap((path) => graph.nodes[path] ?? []);
        rewrite = composeRewrites(rewrite, replaceChain(rewrite.graph, chain, fold(nodes)));
      }
      return rewrite;
    },
  };
}

const node = (type: string): GraphNode => ({ type, parms: {}, flags: {} });

/** Two mirrors cancel: an even run of hflips folds to nothing, an odd one to a single hflip. */
const cancelHflips = chainPass("cancel-hflips", new Set(["ffmpeg::hflip::v1"]), (chain) =>
  chain.length % 2 === 0 ? [] : [node("ffmpeg::hflip::v1")],
);

/** Not real D4 maths: an hflip/vflip run becomes one transpose, so a second pass can fuse the first's output. */
const flipsToTranspose = chainPass("flips-to-transpose", new Set(["ffmpeg::hflip::v1", "ffmpeg::vflip::v1"]), () => [
  { type: "ffmpeg::transpose::v1", parms: { dir: "clock" }, flags: {} },
]);

/** testsrc1 → hflip1 → hflip2 → vflip1, displaying vflip1. */
const flips = (): Graph =>
  buildGraph([
    create("ffmpeg::testsrc::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::vflip::v1"),
    wire("/testsrc1", "/hflip1"),
    wire("/hflip1", "/hflip2"),
    wire("/hflip2", "/vflip1"),
    display("/vflip1"),
  ]);

describe("compile with rewrite passes", () => {
  it("compiles the rewritten graph and hands the target to the node feeding a chain that folds away", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::hflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/hflip2"),
      display("/hflip2"),
    ]);
    const result = createCompiler(ffmpegEmitters, [cancelHflips])(graph, ffmpegTypes);
    expect(result.ok && formatCommand(result.args)).toBe(`ffmpeg -filter_complex '${SOURCE}[testsrc1_o0]' -map '[testsrc1_o0]' -f null -`);
  });

  it("skips the passes with { passes: false }", () => {
    const compile = createCompiler(ffmpegEmitters, [cancelHflips]);
    const result = compile(flips(), ffmpegTypes, { passes: false });
    expect(result.ok && result.args[1]).toBe(
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@hflip1[hflip1_o0];[hflip1_o0]hflip@hflip2[hflip2_o0];[hflip2_o0]vflip@vflip1[vflip1_o0]`,
    );
  });

  it("never changes the user's graph", () => {
    const graph = flips();
    const before: unknown = JSON.parse(JSON.stringify(graph));
    createCompiler(ffmpegEmitters, [cancelHflips, flipsToTranspose])(graph, ffmpegTypes);
    expect(graph).toEqual(before);
  });

  it("composes origins across two passes into the source map, so ffmpeg errors name every user node", () => {
    // cancel-hflips folds hflip1..3 into one hflip (hflip1_fused); flips-to-transpose then folds that and vflip1.
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/hflip2"),
      wire("/hflip2", "/hflip3"),
      wire("/hflip3", "/vflip1"),
      display("/vflip1"),
    ]);
    const result = createCompiler(ffmpegEmitters, [cancelHflips, flipsToTranspose])(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.args[1]).toBe(`${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@hflip1_fused=dir=clock[hflip1_fused_o0]`);
    expect(result.sourceMap["transpose@hflip1_fused"]).toEqual({
      role: "node",
      node: "/hflip1_fused",
      origins: ["/hflip1", "/hflip2", "/hflip3", "/vflip1"],
      inputs: [{ input: 0, node: "/testsrc1", output: 0, stream: { w: 320, h: 240, sar: { num: 1, den: 1 }, fps: 25, duration: 1 } }],
    });
    expect(explainFfmpegError("[transpose@hflip1_fused @ 0x6000012c4000] Invalid argument", result)).toEqual([
      "hflip1_fused (hflip1, hflip2, hflip3, vflip1): Invalid argument",
    ]);
  });

  it("reports a runaway pass as a rewrite-limit problem naming it", () => {
    const runaway: RewritePass = { name: "runaway", run: (graph) => unchangedRewrite({ ...graph }) };
    const result = createCompiler(ffmpegEmitters, [runaway])(flips(), ffmpegTypes);
    expect(result).toEqual({ ok: false, problems: [{ type: "rewrite-limit", pass: "runaway", rounds: 100 }] });
  });
});

import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { d4FusionPass } from "./d4-fusion.js";
import { formatCommand } from "./format-command.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";
import { chainGraph, filtersAfterSource, LONG_CHAIN, PAIRS } from "./test/transform-chains.js";

const SOURCE = "testsrc2@testsrc1=size=320x240:rate=25:duration=1";

function filterComplexOf(graph: Graph, passes = true): string {
  const result = compile(graph, ffmpegTypes, { passes });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.args[1] ?? "";
}

describe("D4 fusion pass, golden commands", () => {
  it.each(PAIRS)("%s,%s folds to '%s'", (first, second, expected) => {
    const { graph } = chainGraph([first, second]);
    expect(filtersAfterSource(filterComplexOf(graph))).toBe(expected);
  });

  it("emits rot180 as hflip then vflip, named after the chain's first node", () => {
    const { graph } = chainGraph(["transpose=clock", "transpose=clock"]);
    expect(filterComplexOf(graph)).toBe(
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@transpose1_fused[transpose1_fused_o0];` +
        "[transpose1_fused_o0]vflip@transpose1_fused1[transpose1_fused1_o0]",
    );
  });

  it("drops an identity chain and maps the node feeding it", () => {
    const { graph } = chainGraph(["transpose=clock", "transpose=cclock"]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok && formatCommand(result.args)).toBe(`ffmpeg -filter_complex '${SOURCE}[testsrc1_o0]' -map '[testsrc1_o0]' -f null -`);
  });

  it("folds a long chain into one transpose whose source map names all seven nodes", () => {
    const { graph, paths } = chainGraph(LONG_CHAIN);
    const result = compile(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@transpose1_fused=dir=clock_flip[transpose1_fused_o0]' ` +
        "-map '[transpose1_fused_o0]' -f null -",
    );
    expect(paths).toEqual(["/transpose1", "/hflip1", "/transpose2", "/vflip1", "/vflip2", "/transpose3", "/hflip2"]);
    expect(result.sourceMap["transpose@transpose1_fused"]).toEqual(
      expect.objectContaining({ role: "node", node: "/transpose1_fused", origins: paths }),
    );
  });

  it("compiles the chain as drawn with { passes: false }", () => {
    const { graph } = chainGraph(LONG_CHAIN);
    expect(filtersAfterSource(filterComplexOf(graph, false))).toBe(LONG_CHAIN.join(","));
  });

  it("leaves a chain already written as its table row alone", () => {
    for (const row of [["hflip"], ["vflip"], ["hflip", "vflip"], ["transpose=clock"], ["transpose=cclock_flip"]]) {
      const { graph } = chainGraph(row);
      expect(d4FusionPass.run(graph, ffmpegTypes).graph).toBe(graph);
    }
  });

  it("rewrites vflip,hflip as the table's hflip,vflip, and a second run then changes nothing", () => {
    const { graph } = chainGraph(["vflip", "hflip"]);
    const once = d4FusionPass.run(graph, ffmpegTypes);
    const nodes = Object.entries(once.graph.nodes).map(([path, node]) => [path, node.type]);
    expect(nodes).toEqual([
      ["/testsrc1", "ffmpeg::testsrc::v1"],
      ["/vflip1_fused", "ffmpeg::hflip::v1"],
      ["/vflip1_fused1", "ffmpeg::vflip::v1"],
    ]);
    expect(d4FusionPass.run(once.graph, ffmpegTypes).graph).toBe(once.graph);
  });
});

describe("D4 fusion pass, barriers", () => {
  it.each([
    ["scale", "ffmpeg::scale::v1", "scale1", "scale=w=iw/2:h=-2"],
    ["crop", "ffmpeg::crop::v1", "crop1", "crop=w=iw/2:h=ih/2:x=(iw-ow)/2:y=(ih-oh)/2"],
  ])("never moves a transform past %s", (_name, type, name, emitted) => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create(type),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", `/${name}`),
      wire(`/${name}`, "/hflip2"),
      wire("/hflip2", "/vflip1"),
      display("/vflip1"),
    ]);
    // hflip2,vflip1 still fuse (to the same filters, so they stay as drawn); hflip1 is alone.
    expect(d4FusionPass.run(graph, ffmpegTypes).graph).toBe(graph);
    expect(filtersAfterSource(filterComplexOf(graph))).toBe(`hflip,${emitted},hflip,vflip`);
  });

  it("stops at a branch: an output with two consumers ends its chain", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::overlay::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/hflip2"),
      wire("/hflip2", "/overlay1", 0),
      wire("/hflip1", "/overlay1", 1),
      display("/overlay1"),
    ]);
    expect(d4FusionPass.run(graph, ffmpegTypes).graph).toBe(graph);
  });

  it("stops at transpose with passthrough", () => {
    const { graph } = chainGraph(["hflip", "transpose=clock", "hflip"]);
    const transpose = graph.nodes["/transpose1"];
    if (transpose === undefined) throw new Error("no /transpose1");
    // The node type has no passthrough parm yet; a file may still carry one (load keeps undeclared parms).
    const withPassthrough: Graph = {
      ...graph,
      nodes: { ...graph.nodes, "/transpose1": { ...transpose, parms: { ...transpose.parms, passthrough: "portrait" } } },
    };
    expect(d4FusionPass.run(withPassthrough, ffmpegTypes).graph).toBe(withPassthrough);
  });

  it("folds the two sides of a barrier separately", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::transpose::v1", { dir: "clock" }),
      create("ffmpeg::transpose::v1", { dir: "clock" }),
      create("ffmpeg::scale::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::hflip::v1"),
      wire("/testsrc1", "/transpose1"),
      wire("/transpose1", "/transpose2"),
      wire("/transpose2", "/scale1"),
      wire("/scale1", "/hflip1"),
      wire("/hflip1", "/hflip2"),
      display("/hflip2"),
    ]);
    expect(filterComplexOf(graph)).toBe(
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@transpose1_fused[transpose1_fused_o0];` +
        "[transpose1_fused_o0]vflip@transpose1_fused1[transpose1_fused1_o0];" +
        "[transpose1_fused1_o0]scale@scale1=w=iw/2:h=-2[scale1_o0]",
    );
  });
});

describe("D4 fusion pass, bypass", () => {
  it("folds a bypassed node as the identity", () => {
    const { graph } = chainGraph(["hflip", "!transpose=clock", "hflip"]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok && formatCommand(result.args)).toBe(`ffmpeg -filter_complex '${SOURCE}[testsrc1_o0]' -map '[testsrc1_o0]' -f null -`);
  });

  it("drops a bypassed node from a chain that keeps a filter", () => {
    const { graph, paths } = chainGraph(["transpose=clock", "!hflip"]);
    const result = compile(graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.args[1]).toBe(`${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@transpose1_fused=dir=clock[transpose1_fused_o0]`);
    expect(result.sourceMap["transpose@transpose1_fused"]?.origins).toEqual(paths);
  });

  it("leaves a bypassed chain with nothing wired into it, so a multi-input keeps its wires", () => {
    const graph = buildGraph([
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::concat::v1"),
      wire("/hflip1", "/concat1", 0),
      wire("/testsrc1", "/concat1", 1),
      bypass("/hflip1"),
      display("/concat1"),
    ]);
    expect(d4FusionPass.run(graph, ffmpegTypes).graph).toBe(graph);
  });
});

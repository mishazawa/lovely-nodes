import { coreNodeTypes, createRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { formatCommand } from "./format-command.js";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";

describe("compile with expressions (ADR 0023)", () => {
  it("fails with expression-unsupported on each parm holding an expression upstream of the target", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1", { rate: { expr: "(ch ../scale1/h)" } }),
      create("ffmpeg::scale::v1", { w: { expr: "(* 2 (ch ../testsrc1/duration))" }, h: { expr: "" } }),
      wire("/testsrc1", "/scale1"),
      display("/scale1"),
    ]);
    expect(compile(graph, ffmpegTypes)).toEqual({
      ok: false,
      problems: [
        { type: "expression-unsupported", path: "/scale1", parm: "h" },
        { type: "expression-unsupported", path: "/scale1", parm: "w" },
        { type: "expression-unsupported", path: "/testsrc1", parm: "rate" },
      ],
    });
  });

  it("does not block a compile when the expression is outside the target's upstream", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::scale::v1", { w: { expr: "(ch ../hflip1/x)" } }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/scale1"),
    ]);
    const result = compile(graph, ffmpegTypes, { target: "/hflip1" });
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -filter_complex 'testsrc2@testsrc1=size=320x240:rate=25:duration=1[testsrc1_o0];" +
        "[testsrc1_o0]hflip@hflip1[hflip1_o0]' -map '[hflip1_o0]' -f null -",
    );
  });

  it("reports expressions after the validate problems of the same subgraph", () => {
    const graph = buildGraph([create("ffmpeg::scale::v1", { w: { expr: "iw" } })]);
    expect(compile(graph, ffmpegTypes)).toEqual({
      ok: false,
      problems: [
        { type: "empty-input", path: "/scale1", input: 0 },
        { type: "expression-unsupported", path: "/scale1", parm: "w" },
      ],
    });
  });

  it("reports an expression inside a subnet the target reads through", () => {
    const types = createRegistry([...coreNodeTypes, ...ffmpegNodeTypes]);
    const graph = buildGraph(
      [
        create("core::subnet::v1"),
        { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/subnet1", parms: { duration: { expr: "2" } } },
      ],
      types,
    );
    expect(compile(graph, types)).toEqual({
      ok: false,
      problems: [{ type: "expression-unsupported", path: "/subnet1/testsrc1", parm: "duration" }],
    });
  });

  it("fails on a broken reference or a reference cycle upstream, before expression-unsupported", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1", { rate: { expr: "(ch ../gone1/fps)" } }),
      create("ffmpeg::scale::v1", { w: { expr: "(ch h)" }, h: { expr: "(ch w)" } }),
      wire("/testsrc1", "/scale1"),
      display("/scale1"),
    ]);
    const cycle = [
      { path: "/scale1", parm: "h" },
      { path: "/scale1", parm: "w" },
    ];
    expect(compile(graph, ffmpegTypes)).toEqual({
      ok: false,
      problems: [
        { type: "reference-cycle", path: "/scale1", parm: "w", cycle },
        { type: "reference-cycle", path: "/scale1", parm: "h", cycle },
        { type: "broken-reference", path: "/testsrc1", parm: "rate", reference: "../gone1/fps", target: "/gone1/fps", reason: "no-node" },
        { type: "expression-unsupported", path: "/scale1", parm: "h" },
        { type: "expression-unsupported", path: "/scale1", parm: "w" },
        { type: "expression-unsupported", path: "/testsrc1", parm: "rate" },
      ],
    });
  });

  it("is not blocked by a broken reference or a cycle outside the target's upstream", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::scale::v1", { w: { expr: "(ch ../gone1/x)" }, h: { expr: "(ch h)" } }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/scale1"),
    ]);
    const result = compile(graph, ffmpegTypes, { target: "/hflip1" });
    expect(result.ok).toBe(true);
  });

  it("resolves a reference out of the upstream subgraph against the whole graph", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1", { rate: { expr: "(ch ../scale1/w)" } }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::scale::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/scale1"),
    ]);
    expect(compile(graph, ffmpegTypes, { target: "/hflip1" })).toEqual({
      ok: false,
      problems: [{ type: "expression-unsupported", path: "/testsrc1", parm: "rate" }],
    });
  });
});

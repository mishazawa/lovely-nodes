import { DOT_TYPE, coreNodeTypes, createRegistry, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { formatCommand } from "./format-command.js";
import { ffmpegNodeTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";

const types = createRegistry([...coreNodeTypes, ...ffmpegNodeTypes]);
const SOURCE = "testsrc2@testsrc1=size=320x240:rate=25:duration=1";

/** testsrc1 → transpose1 (clock) → dot1 → transpose2 (clock), displaying transpose2. */
const rot180AcrossDot = (): Graph =>
  buildGraph(
    [
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::transpose::v1", { dir: "clock" }),
      create(DOT_TYPE),
      create("ffmpeg::transpose::v1", { dir: "clock" }),
      wire("/testsrc1", "/transpose1"),
      wire("/transpose1", "/dot1"),
      wire("/dot1", "/transpose2"),
      display("/transpose2"),
    ],
    types,
  );

describe("compile with dots", () => {
  it("folds a D4 chain across a dot, as if the dot were not there", () => {
    const result = compile(rot180AcrossDot(), types);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.args[1]).toBe(
      `${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip@transpose1_fused[transpose1_fused_o0];` +
        "[transpose1_fused_o0]vflip@transpose1_fused1[transpose1_fused1_o0]",
    );
    expect(result.sourceMap["hflip@transpose1_fused"]?.origins).toEqual(["/transpose1", "/transpose2"]);
  });

  it("leaves no trace of the dot when compiled as drawn", () => {
    const result = compile(rot180AcrossDot(), types, { passes: false });
    expect(result.ok && formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@transpose1=dir=clock[transpose1_o0];` +
        "[transpose1_o0]transpose@transpose2=dir=clock[transpose2_o0]' -map '[transpose2_o0]' -f null -",
    );
  });

  it("compiles what feeds a dot target", () => {
    const result = compile(rot180AcrossDot(), types, { target: "/dot1", passes: false });
    expect(result.ok && formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose@transpose1=dir=clock[transpose1_o0]' ` +
        "-map '[transpose1_o0]' -f null -",
    );
  });

  it("has nothing to compile for a dot target with an empty input", () => {
    const graph = buildGraph([create(DOT_TYPE)], types);
    expect(compile(graph, types, { target: "/dot1" })).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/dot1" }] });
  });

  it("fails on a type mismatch through a dot, reported on the consumer", () => {
    const graph = buildGraph(
      [create("ffmpeg::sine::v1"), create(DOT_TYPE), create("ffmpeg::hflip::v1"), wire("/sine1", "/dot1"), wire("/dot1", "/hflip1"), display("/hflip1")],
      types,
    );
    const result = compile(graph, types);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.map((problem) => ("path" in problem ? problem.path : undefined))).toEqual(["/hflip1"]);
  });
});

import { applyCommand, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { formatCommand } from "./format-command.js";
import { ffmpegTypes } from "./node-types.js";

function build(commands: readonly Command[]): Graph {
  let graph = emptyGraph();
  for (const command of commands) {
    const result = applyCommand(graph, command, ffmpegTypes);
    if (!result.ok) throw new Error(result.error.type);
    graph = result.graph;
  }
  return graph;
}

/** testsrc1 → hflip1, the stage 1 tracer bullet graph. */
const testsrcHflip = build([
  { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/" },
  { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/" },
  { type: "wire/connect", from: { node: "/testsrc1", output: 0 }, to: { node: "/hflip1", input: 0 } },
]);

describe("compile a linear chain", () => {
  it("compiles testsrc → hflip into a labelled filter_complex (golden)", () => {
    const result = compile(testsrcHflip, ffmpegTypes, { target: "/hflip1" });
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -filter_complex 'testsrc2=size=320x240:rate=25:duration=1[testsrc1_o0];[testsrc1_o0]hflip[hflip1_o0]' -map '[hflip1_o0]' -f null -",
    );
  });

  it("sends the result to the given sink", () => {
    const result = compile(testsrcHflip, ffmpegTypes, { target: "/hflip1", sink: ["-f", "md5", "-"] });
    expect(result.ok && result.args.slice(-3)).toEqual(["-f", "md5", "-"]);
  });

  it("compiles only the target and what is upstream of it", () => {
    const result = compile(testsrcHflip, ffmpegTypes, { target: "/testsrc1" });
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -filter_complex 'testsrc2=size=320x240:rate=25:duration=1[testsrc1_o0]' -map '[testsrc1_o0]' -f null -",
    );
  });

  it("defaults the target to the display node of the root network", () => {
    const graph: Graph = {
      nodes: { ...testsrcHflip.nodes, "/hflip1": { type: "ffmpeg::hflip::v1", parms: {}, flags: { display: true } } },
      wires: testsrcHflip.wires,
    };
    const result = compile(graph, ffmpegTypes);
    expect(result.ok && result.args).toContain("[hflip1_o0]");
  });
});

describe("compile problems", () => {
  it("reports a missing target", () => {
    expect(compile(testsrcHflip, ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "no-target" }] });
    expect(compile(testsrcHflip, ffmpegTypes, { target: "/nope" })).toEqual({
      ok: false,
      problems: [{ type: "path-not-found", path: "/nope" }],
    });
  });

  it("reports an empty required input", () => {
    const graph = build([{ type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/" }]);
    expect(compile(graph, ffmpegTypes, { target: "/hflip1" })).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/hflip1", input: 0 }],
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
    const graph: Graph = { nodes: { "/mute1": { type: "ffmpeg::mute::v1", parms: {}, flags: {} } }, wires: [] };
    expect(compile(graph, types, { target: "/mute1" })).toEqual({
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

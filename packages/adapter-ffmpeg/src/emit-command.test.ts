import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { emitCommand } from "./emit-command.js";
import { ffmpegEmitters } from "./emit.js";
import { ffmpegTypes } from "./node-types.js";

const SINK = ["-f", "null", "-"];

// emitCommand trusts compile to have validated its graph; the golden tests in
// compile.test.ts cover the valid shapes. These cover what it still guards itself.
describe("emitCommand", () => {
  it("emits a source straight to the sink", () => {
    const graph: Graph = { nodes: { "/src": { type: "ffmpeg::testsrc::v1", parms: { size: "8x8", rate: 1, duration: 1 }, flags: {} } }, wires: [] };
    expect(emitCommand(graph, ffmpegTypes, ffmpegEmitters, "/src", SINK)).toEqual({
      ok: true,
      args: ["-filter_complex", "testsrc2@src=size=8x8:rate=1:duration=1[src_o0]", "-map", "[src_o0]", ...SINK],
      sourceMap: { "testsrc2@src": { role: "node", node: "/src", inputs: [] } },
      warnings: [],
    });
  });

  it("reports a file writer that feeds the result instead of being the target", () => {
    const graph: Graph = {
      nodes: {
        "/out": { type: "ffmpeg::output::v1", parms: { file: "x.mp4" }, flags: {} },
        "/flip": { type: "ffmpeg::hflip::v1", parms: {}, flags: { bypass: true } },
      },
      wires: [{ from: { node: "/out", output: 0 }, to: { node: "/flip", input: 0 } }],
    };
    expect(emitCommand(graph, ffmpegTypes, ffmpegEmitters, "/flip", SINK)).toEqual({
      ok: false,
      problems: [{ type: "misplaced-output", path: "/out" }],
    });
  });

  it("reports an output target with nothing wired in", () => {
    const graph: Graph = { nodes: { "/out": { type: "ffmpeg::output::v1", parms: { file: "x.mp4" }, flags: {} } }, wires: [] };
    expect(emitCommand(graph, ffmpegTypes, ffmpegEmitters, "/out", SINK)).toEqual({
      ok: false,
      problems: [{ type: "nothing-to-compile", path: "/out" }],
    });
  });

  it("reports a missing target", () => {
    expect(emitCommand({ nodes: {}, wires: [] }, ffmpegTypes, ffmpegEmitters, "/x", SINK)).toEqual({
      ok: false,
      problems: [{ type: "path-not-found", path: "/x" }],
    });
  });
});

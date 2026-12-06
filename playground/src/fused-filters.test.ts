import { compile, ffmpegTypes, formatCommand, type SourceMap } from "@lovely-nodes/adapter-ffmpeg";
import { applyTransaction, emptyGraph, type Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { commandSegments } from "./fused-filters.js";

const create = (nodeType: string, parms?: Record<string, string>): Command =>
  parms === undefined ? { type: "node/create", nodeType, parent: "/" } : { type: "node/create", nodeType, parent: "/", parms };
const connect = (from: string, to: string): Command => ({ type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input: 0 } });

describe("commandSegments", () => {
  it("marks each fused filter call with the nodes it replaces", () => {
    const built = applyTransaction(
      emptyGraph(),
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::transpose::v1", { dir: "clock" }),
        create("ffmpeg::hflip::v1"),
        create("ffmpeg::scale::v1"),
        connect("/testsrc1", "/transpose1"),
        connect("/transpose1", "/hflip1"),
        connect("/hflip1", "/scale1"),
        { type: "flag/set", path: "/scale1", flag: "display", value: true },
      ],
      ffmpegTypes,
    );
    if (!built.ok) throw new Error(built.error.type);
    const result = compile(built.graph, ffmpegTypes);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    const command = formatCommand(result.args);

    const segments = commandSegments(command, result.sourceMap);
    expect(segments.map((segment) => segment.text).join("")).toBe(command);
    expect(segments.filter((segment) => segment.origins !== undefined)).toEqual([
      { text: "transpose@transpose1_fused=dir=cclock_flip", origins: ["/transpose1", "/hflip1"] },
    ]);
  });

  it("matches whole instance names only, and leaves a command without fused filters as one segment", () => {
    const sourceMap: SourceMap = {
      "hflip@a_fused": { role: "node", node: "/a_fused", origins: ["/a"], inputs: [] },
    };
    expect(commandSegments("[x]hflip@a_fused1[y]", sourceMap)).toEqual([{ text: "[x]hflip@a_fused1[y]" }]);
    expect(commandSegments("[x]hflip@a_fused[y]", sourceMap)).toEqual([
      { text: "[x]" },
      { text: "hflip@a_fused", origins: ["/a"] },
      { text: "[y]" },
    ]);
  });
});

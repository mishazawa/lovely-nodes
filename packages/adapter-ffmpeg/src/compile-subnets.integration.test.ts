// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Compares runs inside the same test, never a stored md5 (ADR 0006).
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, coreNodeTypes, createRegistry, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegNodeTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const types = createRegistry([...coreNodeTypes, ...ffmpegNodeTypes]);
const MD5_SINK = ["-f", "md5", "-"];

function createIn(parent: string, nodeType: string, name: string, parms: Readonly<Record<string, number>> = {}): Command {
  return { type: "node/create", nodeType, parent, name, parms };
}

function md5OfGraph(graph: Graph): string {
  const compiled = compile(graph, types, { sink: MD5_SINK });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: subnets", () => {
  it("a chain split across nested subnets renders the same frames as the flat chain", () => {
    const flat = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("ffmpeg::vflip::v1"),
        wire("/testsrc1", "/hflip1"),
        wire("/hflip1", "/vflip1"),
        display("/vflip1"),
      ],
      types,
    );
    // testsrc1 → outer[in1 → inner[in1 → hflip1 → out1] → out1] → vflip1, so ffmpeg sees `outer.inner.hflip1`.
    const nested = buildGraph(
      [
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
      ],
      types,
    );
    expect(md5OfGraph(nested)).toBe(md5OfGraph(flat));
  });
});

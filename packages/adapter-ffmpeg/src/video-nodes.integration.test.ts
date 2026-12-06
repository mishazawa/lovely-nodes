// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Each stage 2 video node, compiled from a graph, must render the same frames as a
// hand-written ffmpeg command in the same test; never a stored md5 (ADR 0006).
import { type Command, type Graph, type ParmValue } from "@lovely-nodes/core";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { escapeOptionValue } from "./filtergraph-escape.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { canDrawText, hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];
const SOURCE = "testsrc2=size=320x240:rate=25:duration=1";

function md5OfGraph(graph: Graph): string {
  const compiled = compile(graph, ffmpegTypes, { sink: MD5_SINK });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

/** testsrc1 → one node of `nodeType` named `name`, displayed. */
function single(nodeType: string, name: string, parms?: Readonly<Record<string, ParmValue>>): Graph {
  const commands: Command[] = [create("ffmpeg::testsrc::v1"), create(nodeType, parms), wire("/testsrc1", `/${name}`), display(`/${name}`)];
  return buildGraph(commands);
}

/** The md5 of testsrc filtered by `-vf <filter>`, written by hand. */
function handWritten(filter: string): string {
  return md5Of(["-f", "lavfi", "-i", SOURCE, "-vf", filter, ...MD5_SINK]);
}

const unfiltered = (): string => md5Of(["-f", "lavfi", "-i", SOURCE, ...MD5_SINK]);

/**
 * The md5 of a hand-written `-filter_complex` with its sources inside the graph. Overlay
 * tests need this: an in-graph `testsrc2` negotiates `yuva420p` with overlay, while a
 * `-f lavfi -i` source is fixed to `yuv420p`, so the same picture would hash differently.
 */
function handWrittenGraph(filterComplex: string): string {
  return md5Of(["-filter_complex", filterComplex, "-map", "[out]", ...MD5_SINK]);
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: stage 2 video nodes", () => {
  it.each([
    ["ffmpeg::scale::v1", "scale1", "scale=160:-2"],
    ["ffmpeg::crop::v1", "crop1", "crop=160:120:80:60"],
    ["ffmpeg::trim::v1", "trim1", "trim=0:0.5,setpts=PTS-STARTPTS"],
    ["ffmpeg::fps::v1", "fps1", "fps=10"],
  ])("%s with default parms renders like the hand-written -vf filter", (nodeType, name, filter) => {
    const compiled = md5OfGraph(single(nodeType, name));
    expect(compiled).toBe(handWritten(filter));
    // Guards against a vacuous pass: the node must actually change the frames.
    expect(compiled).not.toBe(unfiltered());
  });

  it("scale accepts expressions with commas", () => {
    const compiled = md5OfGraph(single("ffmpeg::scale::v1", "scale1", { w: "min(iw,100)", h: "-2" }));
    expect(compiled).toBe(handWritten("scale=100:-2"));
  });

  it("trim from a later start renders the same frames as a hand-written trim", () => {
    const compiled = md5OfGraph(single("ffmpeg::trim::v1", "trim1", { start: 0.4, duration: 0.2 }));
    expect(compiled).toBe(handWritten("trim=start=0.4:duration=0.2,setpts=PTS-STARTPTS"));
    expect(compiled).not.toBe(handWritten("trim=start=0:duration=0.2,setpts=PTS-STARTPTS"));
  });

  it("overlay of two sources renders like the hand-written two-input graph", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1", { size: "160x120" }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::overlay::v1", { x: "W-w-10", y: "10" }),
      wire("/testsrc1", "/overlay1", 0),
      wire("/testsrc2", "/hflip1"),
      wire("/hflip1", "/overlay1", 1),
      display("/overlay1"),
    ]);
    const small = "testsrc2=size=160x120:rate=25:duration=1";
    const run = (x: string): string => handWrittenGraph(`${SOURCE}[main];${small}[s];[s]hflip[f];[main][f]overlay=${x}:10[out]`);
    expect(md5OfGraph(graph)).toBe(run("150"));
    expect(md5OfGraph(graph)).not.toBe(run("10"));
  });

  it("one source fanned out into both overlay inputs renders like the hand-written split", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::scale::v1", { w: "iw/4", h: "-2" }),
      create("ffmpeg::overlay::v1"),
      wire("/testsrc1", "/overlay1", 0),
      wire("/testsrc1", "/scale1"),
      wire("/scale1", "/overlay1", 1),
      display("/overlay1"),
    ]);
    const compiled = md5OfGraph(graph);
    expect(compiled).toBe(handWrittenGraph(`${SOURCE}[in];[in]split[main][small];[small]scale=80:60[s];[main][s]overlay=10:10[out]`));
    expect(compiled).not.toBe(handWrittenGraph(`${SOURCE}[in];[in]split[main][small];[small]scale=80:60[s];[main][s]overlay=0:0[out]`));
  });
});

describe.skipIf(!canDrawText())("ffmpeg integration: drawtext (needs drawtext and a default font)", () => {
  it("draws the default text like a hand-written drawtext", () => {
    const compiled = md5OfGraph(single("ffmpeg::drawtext::v1", "drawtext1"));
    expect(compiled).toBe(handWritten("drawtext=text=lovely-nodes:x=10:y=10:fontsize=24:fontcolor=white"));
    expect(compiled).not.toBe(unfiltered());
  });

  it("draws text full of filtergraph syntax literally, like the same text read from a file", () => {
    const text = "it's 100%: [a], b; %{pts} \\n";
    const directory = mkdtempSync(`${tmpdir()}/lovely-nodes-drawtext-`);
    try {
      const file = `${directory}/text.txt`;
      writeFileSync(file, text);
      const fromFile = `drawtext=textfile=${escapeOptionValue(file)}:expansion=none:x=10:y=10:fontsize=24:fontcolor=white`;
      const compiled = md5OfGraph(single("ffmpeg::drawtext::v1", "drawtext1", { text }));
      expect(compiled).toBe(handWritten(fromFile));
      expect(compiled).not.toBe(handWritten("drawtext=text=it:x=10:y=10:fontsize=24:fontcolor=white"));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

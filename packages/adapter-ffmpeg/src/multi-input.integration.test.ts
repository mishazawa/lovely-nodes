// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// amix, concat and aconcat, compiled from graphs, must hash the same as a hand-written
// ffmpeg command in the same test; never a stored md5 (ADR 0006).
import type { Command, Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];
const VIDEO_SOURCE = "testsrc2=size=320x240:rate=25:duration=1";

function md5OfGraph(graph: Graph): string {
  const compiled = compile(graph, ffmpegTypes, { sink: MD5_SINK });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

/** A hand-written command: one `-f lavfi -i` per source, then `filterComplex` ending in `[out]`. */
function handWritten(sources: readonly string[], filterComplex: string): string {
  const inputs: string[] = [];
  for (const source of sources) inputs.push("-f", "lavfi", "-i", source);
  return md5Of([...inputs, "-filter_complex", filterComplex, "-map", "[out]", ...MD5_SINK]);
}

const sine = (frequency: number, duration: number): string => `sine=frequency=${String(frequency)}:duration=${String(duration)}`;

/** sines of the given frequencies and durations, each wired into `/<node>1` in that order. */
function sinesInto(nodeType: string, node: string, sines: readonly (readonly [number, number])[], parms = {}): Command[] {
  const commands: Command[] = [];
  for (const [frequency, duration] of sines) commands.push(create("ffmpeg::sine::v1", { frequency, duration }));
  commands.push(create(nodeType, parms));
  for (let index = 0; index < sines.length; index++) commands.push(wire(`/sine${String(index + 1)}`, `/${node}1`, index));
  commands.push(display(`/${node}1`));
  return commands;
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: multi-input nodes", () => {
  it("amix of two sines hashes like the hand-written amix", () => {
    const graph = buildGraph(sinesInto("ffmpeg::amix::v1", "amix", [[440, 1], [660, 1]]));
    const compiled = md5OfGraph(graph);
    expect(compiled).toBe(handWritten([sine(440, 1), sine(660, 1)], "[0:a][1:a]amix=2[out]"));
    // Guards against a vacuous pass: the second sine must reach the mix.
    expect(compiled).not.toBe(handWritten([sine(440, 1)], "[0:a]amix=1[out]"));
  });

  it("amix of three sines with duration and normalize hashes like the hand-written amix", () => {
    const sines = [[440, 1], [660, 0.5], [880, 2]] as const;
    const graph = buildGraph(sinesInto("ffmpeg::amix::v1", "amix", sines, { duration: "shortest", normalize: false }));
    const compiled = md5OfGraph(graph);
    const sources = sines.map(([frequency, duration]) => sine(frequency, duration));
    expect(compiled).toBe(handWritten(sources, "[0:a][1:a][2:a]amix=inputs=3:duration=shortest:normalize=false[out]"));
    expect(compiled).not.toBe(handWritten(sources, "[0:a][1:a][2:a]amix=inputs=3:duration=shortest[out]"));
  });

  it("concat of two testsrc clips hashes like the hand-written concat, in wire order", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::concat::v1"),
      wire("/testsrc1", "/concat1", 0),
      wire("/testsrc2", "/hflip1"),
      wire("/hflip1", "/concat1", 1),
      display("/concat1"),
    ]);
    const compiled = md5OfGraph(graph);
    const graphOf = (first: string, second: string): string =>
      md5Of(["-filter_complex", `${VIDEO_SOURCE}[a];${VIDEO_SOURCE},hflip[b];${first}${second}concat=n=2[out]`, "-map", "[out]", ...MD5_SINK]);
    expect(compiled).toBe(graphOf("[a]", "[b]"));
    // The flipped clip second, not first: order matters.
    expect(compiled).not.toBe(graphOf("[b]", "[a]"));
  });

  it("aconcat of sines hashes like the hand-written audio concat, and a reorder changes it", () => {
    const sines = [[440, 0.5], [660, 1], [880, 0.25]] as const;
    const sources = sines.map(([frequency, duration]) => sine(frequency, duration));
    const graph = buildGraph(sinesInto("ffmpeg::aconcat::v1", "aconcat", sines));
    expect(md5OfGraph(graph)).toBe(handWritten(sources, "[0:a][1:a][2:a]concat=n=3:v=0:a=1[out]"));

    const reordered = buildGraph([
      ...sinesInto("ffmpeg::aconcat::v1", "aconcat", sines),
      { type: "wire/reorder", node: "/aconcat1", from: 2, to: 0 },
    ]);
    const compiledReordered = md5OfGraph(reordered);
    expect(compiledReordered).toBe(handWritten(sources, "[2:a][0:a][1:a]concat=n=3:v=0:a=1[out]"));
    expect(compiledReordered).not.toBe(md5OfGraph(graph));
  });

  it("one sine fanned out into amix twice hashes like the hand-written asplit", () => {
    const graph = buildGraph([
      create("ffmpeg::sine::v1"),
      create("ffmpeg::volume::v1", { volume: "0.25" }),
      create("ffmpeg::amix::v1"),
      wire("/sine1", "/amix1", 0),
      wire("/sine1", "/volume1"),
      wire("/volume1", "/amix1", 1),
      display("/amix1"),
    ]);
    const compiled = md5OfGraph(graph);
    expect(compiled).toBe(handWritten([sine(440, 1)], "[0:a]asplit[x][y];[y]volume=0.25[q];[x][q]amix=2[out]"));
    expect(compiled).not.toBe(handWritten([sine(440, 1)], "[0:a]asplit[x][y];[x][y]amix=2[out]"));
  });
});

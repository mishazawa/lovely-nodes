// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Compares runs inside the same test, never a stored md5 (ADR 0006).
import { createRegistry, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, createCompiler } from "./compile.js";
import { ffmpegEmitters, optionsFilter } from "./emit.js";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";
import { buildGraph, create, display, wire } from "./test/build-graph.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";

const MD5_SINK = ["-f", "md5", "-"];
const SOURCE = "testsrc2=size=320x240:rate=25:duration=1";

type Step = { readonly nodeType: string; readonly parms?: Readonly<Record<string, string>> };

/** testsrc1 followed by the given filter nodes (named step1, step2, …), the last one displayed. */
function chain(steps: readonly Step[]): Graph {
  const commands: Command[] = [create("ffmpeg::testsrc::v1")];
  let previous = "/testsrc1";
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    if (step === undefined) continue;
    const name = `step${index + 1}`;
    commands.push({ type: "node/create", nodeType: step.nodeType, parent: "/", name, parms: step.parms ?? {} });
    commands.push(wire(previous, `/${name}`));
    previous = `/${name}`;
  }
  commands.push(display(previous));
  return buildGraph(commands);
}

const HFLIP: Step = { nodeType: "ffmpeg::hflip::v1" };
const VFLIP: Step = { nodeType: "ffmpeg::vflip::v1" };
const transpose = (dir: string): Step => ({ nodeType: "ffmpeg::transpose::v1", parms: { dir } });

function md5OfGraph(graph: Graph): string {
  const compiled = compile(graph, ffmpegTypes, { sink: MD5_SINK });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return md5Of(compiled.args);
}

const unflipped = (): string => md5OfGraph(chain([]));

describe.skipIf(!hasFfmpeg())("ffmpeg integration", () => {
  it("compiled testsrc → hflip renders the same frames as a hand-written command", () => {
    const compiledMd5 = md5OfGraph(chain([HFLIP]));
    const handWritten = ["-f", "lavfi", "-i", SOURCE, "-vf", "hflip", ...MD5_SINK];
    expect(compiledMd5).toBe(md5Of(handWritten));
    // Guards against a vacuous pass: the flip must actually change the frames.
    expect(compiledMd5).not.toBe(unflipped());
  });

  it("transpose=clock,hflip,transpose=clock renders the same frames as hflip", () => {
    const rotated = md5OfGraph(
chain([transpose("clock"), HFLIP, transpose("clock")]),
    );
    expect(rotated).toBe(md5OfGraph(chain([HFLIP])));
    expect(rotated).not.toBe(unflipped());
  });

  it("transpose=clock,hflip,transpose=cclock renders the same frames as vflip", () => {
    const rotated = md5OfGraph(
chain([transpose("clock"), HFLIP, transpose("cclock")]),
    );
    expect(rotated).toBe(md5OfGraph(chain([VFLIP])));
    expect(rotated).not.toBe(unflipped());
    expect(rotated).not.toBe(md5OfGraph(chain([HFLIP])));
  });

  it("a fanned-out source split into two branches renders like the hand-written graph", () => {
    const types = createRegistry([
      ...ffmpegNodeTypes,
      { type: "test::hstack::v1", inputs: [{ accepts: ["video"] }, { accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
    ]);
    const compileWithStack = createCompiler({ ...ffmpegEmitters, "test::hstack::v1": optionsFilter("hstack", []) });
    const graph = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("ffmpeg::vflip::v1"),
        create("test::hstack::v1"),
        wire("/testsrc1", "/hflip1"),
        wire("/testsrc1", "/vflip1"),
        wire("/hflip1", "/hstack1", 0),
        wire("/vflip1", "/hstack1", 1),
        display("/hstack1"),
      ],
      types,
    );
    const compiled = compileWithStack(graph, types, { sink: MD5_SINK });
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));

    const handWritten = ["-f", "lavfi", "-i", SOURCE, "-filter_complex", "[0:v]split[a][b];[a]hflip[l];[b]vflip[r];[l][r]hstack[out]", "-map", "[out]", ...MD5_SINK];
    const swapped = ["-f", "lavfi", "-i", SOURCE, "-filter_complex", "[0:v]split[a][b];[a]vflip[l];[b]hflip[r];[l][r]hstack[out]", "-map", "[out]", ...MD5_SINK];
    expect(md5Of(compiled.args)).toBe(md5Of(handWritten));
    expect(md5Of(compiled.args)).not.toBe(md5Of(swapped));
  });
});

import { createRegistry, emptyGraph, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile, createCompiler } from "./compile.js";
import { ffmpegEmitters, optionsFilter } from "./emit.js";
import { formatCommand } from "./format-command.js";
import { ffmpegNodeTypes, ffmpegTypes } from "./node-types.js";
import type { RewritePass } from "./rewrite-passes.js";
import { buildGraph, bypass, create, display, wire } from "./test/build-graph.js";

const SOURCE = "testsrc2=size=320x240:rate=25:duration=1";

function commandOf(graph: Graph, target?: string): string | undefined {
  const result = compile(graph, ffmpegTypes, target === undefined ? {} : { target });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return formatCommand(result.args);
}

/** testsrc1 → transpose1 → hflip1 → vflip1 */
const chainCommands = [
  create("ffmpeg::testsrc::v1"),
  create("ffmpeg::transpose::v1"),
  create("ffmpeg::hflip::v1"),
  create("ffmpeg::vflip::v1"),
  wire("/testsrc1", "/transpose1"),
  wire("/transpose1", "/hflip1"),
  wire("/hflip1", "/vflip1"),
];

/**
 * A test-only two-input node, so fan-out can reach one target through two branches.
 * None of the six stage 1 types has two inputs.
 */
const stackTypes = createRegistry([
  ...ffmpegNodeTypes,
  { type: "test::stack::v1", inputs: [{ accepts: ["video"] }, { accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
]);
const compileWithStack = createCompiler({ ...ffmpegEmitters, "test::stack::v1": optionsFilter("hstack", []) });

describe("compile golden commands", () => {
  it("compiles a linear chain up to the display node", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1")]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose=dir=clock[transpose1_o0];` +
        `[transpose1_o0]hflip[hflip1_o0];[hflip1_o0]vflip[vflip1_o0]' -map '[vflip1_o0]' -f null -`,
    );
  });

  it("compiles only up to a mid-chain display node", () => {
    const graph = buildGraph([...chainCommands, display("/hflip1")]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose=dir=clock[transpose1_o0];` +
        `[transpose1_o0]hflip[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("passes a bypassed node's input through", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1"), bypass("/hflip1")]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]transpose=dir=clock[transpose1_o0];` +
        `[transpose1_o0]vflip[vflip1_o0]' -map '[vflip1_o0]' -f null -`,
    );
  });

  it("writes an output target's file", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip[hflip1_o0]' -map '[hflip1_o0]' out.mp4`,
    );
  });

  it("sends a bypassed output target's input to the sink instead of writing", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/testsrc1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
      bypass("/output1"),
    ]);
    expect(commandOf(graph)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("inserts split=N for fan-out, branches in consumer path order", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("ffmpeg::vflip::v1"),
        create("test::stack::v1"),
        wire("/testsrc1", "/hflip1"),
        wire("/testsrc1", "/vflip1"),
        // vflip feeds input 0, so it is emitted first; its branch is still _s1 (path order).
        wire("/vflip1", "/stack1", 0),
        wire("/hflip1", "/stack1", 1),
        display("/stack1"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]split=2[testsrc1_o0_s0][testsrc1_o0_s1];` +
        `[testsrc1_o0_s1]vflip[vflip1_o0];[testsrc1_o0_s0]hflip[hflip1_o0];[vflip1_o0][hflip1_o0]hstack[stack1_o0]' ` +
        `-map '[stack1_o0]' -f null -`,
    );
  });

  it("reads a file input with -i and refers to it as [N:v]", () => {
    const graph = buildGraph([
      create("ffmpeg::input::v1", { file: "in.mp4" }),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::output::v1", { file: "out.mp4" }),
      wire("/input1", "/hflip1"),
      wire("/hflip1", "/output1"),
      display("/output1"),
    ]);
    expect(commandOf(graph)).toBe("ffmpeg -i in.mp4 -filter_complex '[0:v]hflip[hflip1_o0]' -map '[hflip1_o0]' out.mp4");
  });
});

describe("compile details", () => {
  it("sends the result to the given sink", () => {
    const graph = buildGraph([...chainCommands]);
    const result = compile(graph, ffmpegTypes, { target: "/hflip1", sink: ["-f", "md5", "-"] });
    expect(result.ok && result.args.slice(-3)).toEqual(["-f", "md5", "-"]);
  });

  it("has exactly one -map", () => {
    const graph = buildGraph([...chainCommands, display("/vflip1")]);
    const result = compile(graph, ffmpegTypes);
    expect(result.ok && result.args.filter((arg) => arg === "-map")).toEqual(["-map"]);
  });

  it("does not split for consumers outside the target's upstream", () => {
    const graph = buildGraph([
      create("ffmpeg::testsrc::v1"),
      create("ffmpeg::hflip::v1"),
      create("ffmpeg::vflip::v1"),
      wire("/testsrc1", "/hflip1"),
      wire("/testsrc1", "/vflip1"),
    ]);
    expect(commandOf(graph, "/hflip1")).toBe(
      `ffmpeg -filter_complex '${SOURCE}[testsrc1_o0];[testsrc1_o0]hflip[hflip1_o0]' -map '[hflip1_o0]' -f null -`,
    );
  });

  it("maps a file input directly when there are no filters", () => {
    const graph = buildGraph([create("ffmpeg::input::v1", { file: "in.mp4" })]);
    expect(commandOf(graph)).toBe("ffmpeg -i in.mp4 -map 0:v -f null -");
  });

  it("numbers file inputs in the order they are reached and splits a fanned-out input", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::input::v1", { file: "a.mp4" }),
        create("ffmpeg::input::v1", { file: "b.mp4" }),
        create("test::stack::v1"),
        create("test::stack::v1"),
        wire("/input2", "/stack1", 0),
        wire("/input1", "/stack1", 1),
        wire("/stack1", "/stack2", 0),
        wire("/input1", "/stack2", 1),
        display("/stack2"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    expect(result.ok && formatCommand(result.args)).toBe(
      "ffmpeg -i b.mp4 -i a.mp4 -filter_complex '[1:v]split=2[input1_o0_s0][input1_o0_s1];" +
        "[0:v][input1_o0_s0]hstack[stack1_o0];[stack1_o0][input1_o0_s1]hstack[stack2_o0]' -map '[stack2_o0]' -f null -",
    );
  });

  it("follows only a bypassed target.s input 0", () => {
    const graph = buildGraph(
      [
        create("ffmpeg::testsrc::v1"),
        create("ffmpeg::hflip::v1"),
        create("test::stack::v1"),
        wire("/testsrc1", "/stack1", 0),
        wire("/testsrc1", "/hflip1"),
        wire("/hflip1", "/stack1", 1),
        display("/stack1"),
        bypass("/stack1"),
      ],
      stackTypes,
    );
    const result = compileWithStack(graph, stackTypes);
    // stack1 is bypassed, so its input 0 (testsrc1) is the result; hflip1 is not on that path.
    expect(result.ok && formatCommand(result.args)).toBe(`ffmpeg -filter_complex '${SOURCE}[testsrc1_o0]' -map '[testsrc1_o0]' -f null -`);
  });

  it("runs the rewrite passes on the upstream subgraph before emit", () => {
    const seen: string[][] = [];
    const record: RewritePass = (graph) => {
      seen.push(Object.keys(graph.nodes).sort());
      return graph;
    };
    const compileWithPass = createCompiler(ffmpegEmitters, [record]);
    const graph = buildGraph([...chainCommands]);
    compileWithPass(graph, ffmpegTypes, { target: "/transpose1" });
    expect(seen).toEqual([["/testsrc1", "/transpose1"]]);
  });
});

describe("compile problems", () => {
  it("reports a missing target", () => {
    expect(compile(emptyGraph(), ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "no-target" }] });
    expect(compile(buildGraph(chainCommands), ffmpegTypes, { target: "/nope" })).toEqual({
      ok: false,
      problems: [{ type: "path-not-found", path: "/nope" }],
    });
  });

  it("reports an empty required input", () => {
    const graph = buildGraph([create("ffmpeg::hflip::v1")]);
    expect(compile(graph, ffmpegTypes, { target: "/hflip1" })).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/hflip1", input: 0 }],
    });
  });

  it("reports an empty input on the consumer of a bypassed node with nothing upstream", () => {
    const graph = buildGraph([create("ffmpeg::hflip::v1"), create("ffmpeg::vflip::v1"), wire("/hflip1", "/vflip1"), bypass("/hflip1")]);
    expect(compile(graph, ffmpegTypes, { target: "/vflip1" })).toEqual({
      ok: false,
      problems: [{ type: "empty-input", path: "/vflip1", input: 0 }],
    });
  });

  it("reports a bypassed target that forwards nothing", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), bypass("/testsrc1")]);
    expect(compile(graph, ffmpegTypes)).toEqual({ ok: false, problems: [{ type: "nothing-to-compile", path: "/testsrc1" }] });
  });

  it("ignores problems in other branches", () => {
    const graph = buildGraph([...chainCommands, create("ffmpeg::hflip::v1"), display("/hflip1")]);
    expect(compile(graph, ffmpegTypes).ok).toBe(true);
    expect(compile(graph, ffmpegTypes, { target: "/hflip2" }).ok).toBe(false);
  });

  it("reports a menu token transpose does not know", () => {
    const graph = buildGraph([create("ffmpeg::testsrc::v1"), create("ffmpeg::transpose::v1", { dir: "upside" }), wire("/testsrc1", "/transpose1")]);
    expect(compile(graph, ffmpegTypes, { target: "/transpose1" })).toEqual({
      ok: false,
      problems: [
        {
          type: "invalid-menu-token",
          path: "/transpose1",
          parm: "dir",
          value: "upside",
          menuItems: ["clock", "cclock", "clock_flip", "cclock_flip"],
        },
      ],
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
    const graph: Graph = {
      nodes: {
        "/mute1": { type: "ffmpeg::mute::v1", parms: {}, flags: {} },
        "/hflip1": { type: "ffmpeg::hflip::v1", parms: {}, flags: {} },
      },
      wires: [{ from: { node: "/mute1", output: 0 }, to: { node: "/hflip1", input: 0 } }],
    };
    expect(compile(graph, types, { target: "/mute1" })).toEqual({
      ok: false,
      problems: [{ type: "no-emitter", path: "/mute1", nodeType: "ffmpeg::mute::v1" }],
    });
    expect(compile(graph, types, { target: "/hflip1" })).toEqual({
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

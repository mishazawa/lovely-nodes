import type { CompileResult } from "@lovely-nodes/adapter-ffmpeg";
import { describe, expect, it } from "vitest";
import { adapterProblemsOf } from "./compile-problems.js";

describe("adapterProblemsOf", () => {
  it("is empty for a clean compile", () => {
    expect(adapterProblemsOf({ ok: true, args: [], sourceMap: {}, warnings: [] })).toEqual([]);
  });

  it("puts a compile's warnings on their nodes", () => {
    const result: CompileResult = {
      ok: true,
      args: [],
      sourceMap: {},
      warnings: [{ type: "split-buffering", path: "/concat1", inputs: [0, 1], sources: ["/input1"] }],
    };
    expect(adapterProblemsOf(result)).toEqual([
      {
        type: "adapter",
        path: "/concat1",
        severity: "warning",
        message: "inputs 0, 1 share source input1 through split; ffmpeg buffers waiting segments in memory",
      },
    ]);
  });

  it("puts the compiler's own problems on their nodes as errors, naming the parm of an expression", () => {
    const result: CompileResult = {
      ok: false,
      problems: [
        { type: "expression-unsupported", path: "/scale1", parm: "w" },
        { type: "nothing-to-compile", path: "/out1" },
        {
          type: "stream-mismatch",
          path: "/concat1",
          property: "size",
          input: 1,
          source: "/crop1",
          value: "160x120",
          reference: { input: 0, source: "/hflip1", value: "320x240" },
        },
      ],
    };
    expect(adapterProblemsOf(result)).toEqual([
      { type: "adapter", path: "/scale1", severity: "error", message: "w holds an expression, which this adapter cannot evaluate", parm: "w" },
      { type: "adapter", path: "/out1", severity: "error", message: "nothing to compile: no input reaches it, or it is bypassed with nothing to pass through" },
      { type: "adapter", path: "/concat1", severity: "error", message: "input 1 (crop1) is 160x120, input 0 (hflip1) is 320x240" },
    ]);
  });

  it("puts the block problems on their nodes, naming the iterations parm", () => {
    const result: CompileResult = {
      ok: false,
      problems: [
        { type: "block-iterations", path: "/block_end1", parm: "iterations", value: -1, max: 1000 },
        { type: "block-tap-without-iterations", path: "/hflip1", end: "/block_end1" },
      ],
    };
    expect(adapterProblemsOf(result)).toEqual([
      {
        type: "adapter",
        path: "/block_end1",
        severity: "error",
        message: "iterations must be a whole number from 0 to 1000",
        parm: "iterations",
      },
      { type: "adapter", path: "/hflip1", severity: "error", message: "read outside its block, but block_end1 runs 0 iterations" },
    ]);
  });

  it("leaves out validate's problems and the ones about no node", () => {
    const result: CompileResult = {
      ok: false,
      problems: [
        { type: "empty-input", path: "/hflip1", input: 0 },
        { type: "no-target" },
        { type: "path-not-found", path: "/gone" },
        { type: "rewrite-limit", pass: "fuse", rounds: 100 },
      ],
    };
    expect(adapterProblemsOf(result)).toEqual([]);
  });
});

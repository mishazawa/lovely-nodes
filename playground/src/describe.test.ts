import { describe, expect, it } from "vitest";
import { describeCompileProblem, describeCompileWarning, describeLoadError, describeLoadErrors } from "./describe.js";

describe("describeLoadError", () => {
  it("describes each kind of load error", () => {
    expect(describeLoadError({ type: "not-json" })).toBe("not a JSON object");
    expect(describeLoadError({ type: "newer-version", version: 9 })).toBe("format version 9 is newer than this playground");
    expect(describeLoadError({ type: "malformed", at: "/nodes/~1a1/type", expected: "string" })).toBe(
      "/nodes/~1a1/type: expected string",
    );
    expect(describeLoadError({ type: "malformed", at: "", expected: "object" })).toBe("document: expected object");
    expect(describeLoadError({ type: "missing-wire-node", end: "from", node: "/x1" })).toBe(
      "a wire's from end refers to missing node /x1",
    );
    expect(describeLoadError({ type: "multi-input-gap", node: "/merge1", input: 2 })).toBe(
      "/merge1: multi-input has no wire at input 2",
    );
  });
});

describe("describeLoadErrors", () => {
  it("joins the first few and counts the rest", () => {
    const errors = [
      { type: "bad-path", path: "a" },
      { type: "bad-path", path: "b" },
      { type: "bad-path", path: "c" },
      { type: "bad-path", path: "d" },
    ] as const;
    expect(describeLoadErrors(errors, 2)).toBe('bad node path "a"; bad node path "b"; and 2 more');
    expect(describeLoadErrors(errors.slice(0, 1))).toBe('bad node path "a"');
  });
});

describe("describeCompileProblem", () => {
  it("names the node for compiler problems and core problems alike", () => {
    expect(describeCompileProblem({ type: "no-target" })).toBe("no display node to compile");
    expect(describeCompileProblem({ type: "nothing-to-compile", path: "/hflip1" })).toBe(
      "hflip1: nothing to compile: no input reaches it, or it is bypassed with nothing to pass through",
    );
    expect(describeCompileProblem({ type: "empty-input", path: "/hflip2", input: 0 })).toBe("hflip2: input 0 is empty");
  });

  it("describes the block problems of the unrolling", () => {
    expect(describeCompileProblem({ type: "block-iterations", path: "/block_end1", parm: "iterations", value: -1, max: 1000 })).toBe(
      "block_end1: iterations must be a whole number from 0 to 1000",
    );
    expect(describeCompileProblem({ type: "block-tap-without-iterations", path: "/hflip1", end: "/block_end1" })).toBe(
      "hflip1: read outside its block, but block_end1 runs 0 iterations",
    );
    expect(describeCompileProblem({ type: "blocks-overlap", path: "/a_end", other: "/b_begin" })).toBe(
      "a_end: its block crosses the block of b_begin instead of nesting",
    );
  });

  it("names both concat segments of a stream mismatch", () => {
    const mismatch = {
      type: "stream-mismatch",
      path: "/concat1",
      input: 2,
      source: "/crop1",
      reference: { input: 0, source: "/hflip2", value: "320x240" },
    } as const;
    expect(describeCompileProblem({ ...mismatch, property: "size", value: "160x120" })).toBe(
      "concat1: input 2 (crop1) is 160x120, input 0 (hflip2) is 320x240",
    );
    expect(describeCompileProblem({ ...mismatch, property: "fps", value: "10", reference: { ...mismatch.reference, value: "25" } })).toBe(
      "concat1: input 2 (crop1) runs at 10 fps, input 0 (hflip2) runs at 25 fps",
    );
  });
});

describe("describeCompileWarning", () => {
  it("names the consumer, its inputs and the shared file, with the estimate when known", () => {
    const warning = { type: "split-buffering", path: "/concat1", inputs: [0, 1, 2, 3], sources: ["/input1"] } as const;
    expect(describeCompileWarning(warning)).toBe(
      "concat1: inputs 0–3 share source input1 through split; ffmpeg buffers waiting segments in memory",
    );
    expect(describeCompileWarning({ ...warning, inputs: [0, 2], estimate: { bytes: 4_665_600_000, w: 1920, h: 1080, duration: 60 } })).toBe(
      "concat1: inputs 0, 2 share source input1 through split; ffmpeg buffers waiting segments in memory (≈ 4.7 GB for 1920x1080, 60 s)",
    );
  });
});

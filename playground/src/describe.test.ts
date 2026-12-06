import { describe, expect, it } from "vitest";
import { describeCompileProblem, describeLoadError, describeLoadErrors } from "./describe.js";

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
      "hflip1: bypassed with nothing to pass through",
    );
    expect(describeCompileProblem({ type: "empty-input", path: "/hflip2", input: 0 })).toBe("hflip2: input 0 is empty");
  });
});

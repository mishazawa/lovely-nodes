import { describe, expect, it } from "vitest";
import { problemLines, statusSummary } from "./problemLines.js";

describe("problem lines", () => {
  it("names the node and, for a snippet, the line and column", () => {
    const lines = problemLines([
      { path: "/wrangle1", severity: "error", message: "'nope' is not declared", range: { start: { line: 2, column: 8, offset: 20 }, end: { line: 2, column: 12, offset: 24 } } },
      { path: "/box1", severity: "warning", message: "size is zero" },
    ]);
    expect(lines).toEqual([
      { path: "/wrangle1", severity: "error", text: "2:8 'nope' is not declared" },
      { path: "/box1", severity: "warning", text: "size is zero" },
    ]);
  });
});

describe("status summary", () => {
  it("says there are no problems, and what was printed", () => {
    expect(statusSummary([], [], 0)).toEqual({ severity: "none", text: "No problems" });
    expect(statusSummary([], [], 3)).toEqual({ severity: "none", text: "No problems · 3 lines printed" });
  });

  it("counts errors and warnings and shows the first error before any warning", () => {
    const summary = statusSummary(
      [
        { path: "/box1", severity: "warning", text: "size is zero" },
        { path: "/wrangle1", severity: "error", text: "2:8 'nope' is not declared" },
        { path: "/wrangle2", severity: "error", text: "bad" },
      ],
      [],
      1,
    );
    expect(summary).toEqual({ severity: "error", text: "2 errors, 1 warning · /wrangle1: 2:8 'nope' is not declared · 1 line printed" });
  });

  it("counts scene notices as the scene's problems", () => {
    expect(statusSummary([], [{ severity: "warning", text: "storage is full" }], 0)).toEqual({ severity: "warning", text: "1 warning · scene: storage is full" });
  });
});

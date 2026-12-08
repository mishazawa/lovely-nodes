import { describe, expect, it } from "vitest";
import { sameAdapterProblems, severityOf, worstSeverity, type AdapterProblem } from "./adapter-problem.js";

const error: AdapterProblem = { type: "adapter", path: "/a", severity: "error", message: "snippet: unexpected }" };
const warning: AdapterProblem = { type: "adapter", path: "/a", severity: "warning", message: "slow cook", parm: "snippet" };

describe("severityOf", () => {
  it("is the adapter problem's own severity, and error for a problem of validate", () => {
    expect(severityOf(error)).toBe("error");
    expect(severityOf(warning)).toBe("warning");
    expect(severityOf({ type: "empty-input", path: "/a", input: 0 })).toBe("error");
  });
});

describe("worstSeverity", () => {
  it("is null for no problems, warning for only warnings, error as soon as one is an error", () => {
    expect(worstSeverity([])).toBeNull();
    expect(worstSeverity([warning, warning])).toBe("warning");
    expect(worstSeverity([warning, error])).toBe("error");
    expect(worstSeverity([warning, { type: "outside-subnet", path: "/a" }])).toBe("error");
  });
});

describe("sameAdapterProblems", () => {
  it("compares the lists field by field, in order", () => {
    expect(sameAdapterProblems([], [])).toBe(true);
    expect(sameAdapterProblems([error, warning], [{ ...error }, { ...warning }])).toBe(true);
    expect(sameAdapterProblems([error, warning], [warning, error])).toBe(false);
    expect(sameAdapterProblems([error], [error, warning])).toBe(false);
    expect(sameAdapterProblems([error], [{ ...error, message: "other" }])).toBe(false);
    expect(sameAdapterProblems([error], [{ ...error, severity: "warning" }])).toBe(false);
    expect(sameAdapterProblems([error], [{ ...error, path: "/b" }])).toBe(false);
    expect(sameAdapterProblems([warning], [{ ...warning, parm: "other" }])).toBe(false);
    expect(sameAdapterProblems([error], [{ ...error, parm: "snippet" }])).toBe(false);
  });
});

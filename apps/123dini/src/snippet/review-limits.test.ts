// What one run may build is bounded (runtime-limits.ts): past a limit the run
// stops with a problem and gives its input back, instead of exhausting memory.
import { describe, expect, it } from "vitest";
import { linePointsFixture } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { MAX_ARRAY_LENGTH, MAX_LOG_LINES, MAX_STRING_LENGTH } from "./runtime-limits.js";
import { compileOk } from "./snippet.test-helpers.js";

function runOnLine(source: string) {
  const input = linePointsFixture(2);
  return { input, result: runSnippet(compileOk(source), { inputs: [input], runOver: "point" }) };
}

describe("run limits", () => {
  it("an array written past MAX_ARRAY_LENGTH stops the run; the input comes back", () => {
    const { input, result } = runOnLine(`i@a = 1; int a[]; a[${MAX_ARRAY_LENGTH}] = 1;`);
    expect(result.problems.map((p) => p.message)).toEqual([
      `an array would grow past ${MAX_ARRAY_LENGTH} elements (a write to index ${MAX_ARRAY_LENGTH})`,
    ]);
    expect(result.geometry).toBe(input);
  });

  it("an array just inside the limit is fine", () => {
    const { result } = runOnLine("int a[]; a[999] = 1; i@n = len(a);");
    expect(result.problems).toEqual([]);
  });

  it("a string grown past MAX_STRING_LENGTH stops the run", () => {
    const { input, result } = runOnLine("string s = 'x'; while (1) s += s;");
    expect(result.problems.map((p) => p.message)).toEqual([`a string would grow past ${MAX_STRING_LENGTH} characters`]);
    expect(result.geometry).toBe(input);
  });

  it("printf keeps MAX_LOG_LINES calls and says the log was truncated", () => {
    const { result } = runOnLine(`for (int i = 0; i < ${MAX_LOG_LINES}; i++) printf("%d\\n", i);`);
    expect(result.problems).toEqual([]);
    expect(result.log).toHaveLength(MAX_LOG_LINES + 1);
    expect(result.log[MAX_LOG_LINES - 1]).toBe(String(MAX_LOG_LINES - 1)); // all of point 0; point 1 is cut
    expect(result.log[MAX_LOG_LINES]).toBe(`(log truncated after ${MAX_LOG_LINES} printf calls)`);
  });

  it("one printf of many lines is cut at MAX_LOG_LINES lines", () => {
    const { result } = runOnLine(`string s = ''; for (int i = 0; i < ${MAX_LOG_LINES}; i++) s += 'x\\n'; if (@ptnum == 0) printf(s + s);`);
    expect(result.log).toHaveLength(MAX_LOG_LINES + 1);
    expect(result.log[MAX_LOG_LINES]).toBe(`(log truncated after ${MAX_LOG_LINES} lines)`);
  });
});

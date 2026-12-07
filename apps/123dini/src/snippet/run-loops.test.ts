import { describe, expect, it } from "vitest";
import { linePointsFixture } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { compileOk } from "./snippet-test-helpers.js";

describe("the loop guard", () => {
  it.each(["while (1) {}", "for (;;) { }", "do { i@x += 1; } while (1);", "int i = 0; while (1) { i++; if (i < 0) break; }"])(
    "stops %s with a problem and gives the input back",
    (source) => {
      const g = linePointsFixture(2);
      const result = runSnippet(compileOk(source), { inputs: [g], runOver: "point", loopLimit: 1000 });
      expect(result.geometry).toBe(g);
      expect(result.problems.map((p) => p.message)).toEqual(["loop limit reached (1000 iterations): is a loop endless?"]);
    },
  );

  it("the budget is shared by all elements of a run", () => {
    const source = "for (int i = 0; i < 4; i++) i@n += 1;";
    const g = linePointsFixture(3);
    expect(runSnippet(compileOk(source), { inputs: [g], runOver: "point", loopLimit: 12 }).problems).toEqual([]);
    expect(runSnippet(compileOk(source), { inputs: [g], runOver: "point", loopLimit: 11 }).problems).toHaveLength(1);
  });

  it("a later run starts with a full budget", () => {
    const program = compileOk("for (int i = 0; i < 4; i++) i@n += 1;");
    const g = linePointsFixture(3);
    expect(runSnippet(program, { inputs: [g], runOver: "point", loopLimit: 12 }).problems).toEqual([]);
    expect(runSnippet(program, { inputs: [g], runOver: "point", loopLimit: 12 }).problems).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { geometryFromArrays, quadFixture } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { compileOk, errorsOf, pointColumn, run } from "./snippet-test-helpers.js";

describe("attribute declarations", () => {
  it("create a missing attribute on the run-over class with the declared value", () => {
    expect(pointColumn("float @mass = 2.5;", "mass", quadFixture())).toEqual([[2.5], [2.5], [2.5], [2.5]]);
    expect(pointColumn("vector @up = {0, 1, 0};", "up", quadFixture())[3]).toEqual([0, 1, 0]);
    expect(pointColumn("vector @n = 1;", "n", quadFixture())[0]).toEqual([1, 1, 1]);
    expect(pointColumn('string @label = "x", @other;', "other", quadFixture())).toEqual(["", "", "", ""]);
  });

  it("rows not written keep the declared value; reads before a write see it", () => {
    expect(pointColumn("float @mass = 2.5; if (@ptnum == 0) @mass = 1;", "mass", quadFixture())).toEqual([[1], [2.5], [2.5], [2.5]]);
    expect(pointColumn("int @count = 3; i@twice = @count * 2;", "twice", quadFixture())).toEqual([6, 6, 6, 6]);
  });

  it("do not change an existing attribute", () => {
    const g = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], pointAttributes: { mass: { type: "float", values: [7, 8] } } });
    const result = run("float @mass = 1;", g);
    expect(result.geometry.points.attributes.get("mass")).toBe(g.points.attributes.get("mass"));
  });

  it("the declared type wins over the known-name table", () => {
    const result = runSnippet(compileOk("float @Cd = 0.5;"), { inputs: [quadFixture()], runOver: "point" });
    expect(result.geometry.points.attributes.get("Cd")?.type).toBe("float");
    expect(errorsOf("float @Cd = 1; @Cd = 2;")).toEqual([]);
  });

  it("problems: a conflicting prefix, a non-constant value, a second declaration, read-only names", () => {
    expect(errorsOf("float @mass = 1; v@mass = 2;")).toEqual(["@mass is bound as vector here but as float before"]);
    expect(errorsOf("float @mass = @P.x;")).toEqual(["an attribute declaration's value must be a constant"]);
    expect(errorsOf("float @mass = 1; float @mass = 2;")).toEqual(["@mass is already declared"]);
    expect(errorsOf("vector v@Cd = 1; float i@k = 1;")).toEqual(["@k is declared float but its prefix says int"]);
    expect(errorsOf("int @ptnum = 1;")).toEqual(["@ptnum cannot be declared"]);
  });
});

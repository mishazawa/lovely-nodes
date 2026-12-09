import { describe, expect, it } from "vitest";
import { geometryFromArrays, type Geometry } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { compileOk, pointColumn } from "./snippet.test-helpers.js";

function grouped(): Geometry {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]],
    polygons: [[0, 1, 2, 3]],
    groups: { point: { top: [1, 3], keep: [0] }, primitive: { face: [0] } },
  });
}

describe("@group_name", () => {
  it("reads membership of the current element; a missing group reads 0", () => {
    expect(pointColumn("i@g = @group_top; i@h = i@group_nothing;", "g", grouped())).toEqual([0, 1, 0, 1]);
    expect(pointColumn("i@h = @group_nothing;", "h", grouped())).toEqual([0, 0, 0, 0]);
  });

  it("a written group is a copy; other groups are shared; non-zero means member", () => {
    const g = grouped();
    const result = runSnippet(compileOk("@group_top = @ptnum == 0; @group_new = @ptnum * 5;"), { inputs: [g], runOver: "point" });
    expect(result.problems).toEqual([]);
    expect([...(result.geometry.points.groups.get("top") ?? [])]).toEqual([1, 0, 0, 0]);
    expect([...(result.geometry.points.groups.get("new") ?? [])]).toEqual([0, 1, 1, 1]);
    expect(result.geometry.points.groups.get("keep")).toBe(g.points.groups.get("keep"));
    expect([...(g.points.groups.get("top") ?? [])]).toEqual([0, 1, 0, 1]);
    expect(result.geometry.points.groups.has("nothing")).toBe(false);
  });

  it("groups of the run-over class: primitives", () => {
    const result = runSnippet(compileOk("i@in = @group_face; @group_odd = @primnum % 2;"), { inputs: [grouped()], runOver: "primitive" });
    expect([...(result.geometry.primitives.groups.get("odd") ?? [])]).toEqual([0]);
  });

  it("the detail has no groups", () => {
    const result = runSnippet(compileOk("i@x = @group_top;"), { inputs: [grouped()], runOver: "detail" });
    expect(result.problems.map((p) => p.message)).toEqual(["@group_top: the detail has no groups"]);
  });
});

import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture, readAttributeRow, withGroup, type Geometry } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { compileOk } from "./snippet.test-helpers.js";

function heights(geometry: Geometry): number[] {
  const p = geometry.points.attributes.get("P");
  if (p === undefined) return expect.fail("no P");
  return Array.from({ length: geometry.points.count }, (_, row) => (readAttributeRow(p, row) as number[])[1] as number);
}

describe("runSnippet with a group", () => {
  it("runs only over the points a pattern selects; the others keep their values", () => {
    const quad = quadFixture();
    const result = runSnippet(compileOk("@P.y = 1;"), { inputs: [quad], runOver: "point", group: "0 2" });
    expect(result.problems).toEqual([]);
    expect(heights(result.geometry)).toEqual([1, 0, 1, 0]);
    expect(heights(quad)).toEqual([0, 0, 0, 0]);
  });

  it("gives a new attribute its default outside the group", () => {
    const result = runSnippet(compileOk("i@hit = 7;"), { inputs: [quadFixture()], runOver: "point", group: "^1" });
    const hit = result.geometry.points.attributes.get("hit");
    if (hit === undefined) return expect.fail("no hit");
    expect([0, 1, 2, 3].map((row) => readAttributeRow(hit, row))).toEqual([7, 0, 7, 7]);
  });

  it("reads a named group of the run-over class", () => {
    const cube = cubeFixture();
    const top = new Uint8Array(cube.primitives.count);
    top[1] = 1;
    const result = runSnippet(compileOk("i@n = 1;"), { inputs: [withGroup(cube, "primitive", "top", top)], runOver: "primitive", group: "top" });
    const n = result.geometry.primitives.attributes.get("n");
    if (n === undefined) return expect.fail("no n");
    expect(Array.from({ length: cube.primitives.count }, (_, row) => readAttributeRow(n, row))).toEqual([0, 1, 0, 0, 0, 0]);
  });

  it("runs over every element with an empty pattern or `*`", () => {
    for (const group of ["", " * "]) {
      const result = runSnippet(compileOk("@P.y = 1;"), { inputs: [quadFixture()], runOver: "point", group });
      expect(heights(result.geometry)).toEqual([1, 1, 1, 1]);
    }
  });

  it("ignores the group when running over detail", () => {
    const result = runSnippet(compileOk("i@d = 3;"), { inputs: [quadFixture()], runOver: "detail", group: "nothing" });
    const d = result.geometry.detail.attributes.get("d");
    expect(d === undefined ? undefined : readAttributeRow(d, 0)).toBe(3);
  });
});

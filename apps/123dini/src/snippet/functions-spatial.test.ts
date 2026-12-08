import { describe, expect, it } from "vitest";
import { geometryFromArrays, linePointsFixture, type Geometry } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet } from "./run.js";
import { nearpoint, nearpoints, pcfind, pointSearch } from "./runtime-spatial.js";
import { compileOk, errorsOf } from "./snippet.test-helpers.js";

/** Runs `source` once (over the detail) and gives what it printed. */
function printed(source: string, inputs: readonly (Geometry | undefined)[]): readonly string[] {
  const result = runSnippet(compileOk(source), { inputs, runOver: "detail" });
  expect(result.problems).toEqual([]);
  return result.log;
}

/** Points 0 … 4 along x at 0, 1, 2, 3, 4; groups `even` (0, 2, 4) and `last` (4); `Cd` runs backwards. */
const line = geometryFromArrays({
  points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]],
  pointAttributes: {
    Cd: { type: "vector", values: [[4, 0, 0], [3, 0, 0], [2, 0, 0], [1, 0, 0], [0, 0, 0]] },
    w: { type: "float", values: [0, 1, 2, 3, 4] },
  },
  groups: { point: { even: [0, 2, 4], last: [4] } },
});

describe("nearpoint", () => {
  it("gives the nearest point of an input, -1 for none", () => {
    expect(printed('printf("%d %d %d\\n", nearpoint(1, {2.4, 0, 0}), nearpoint(1, {-9, 1, 0}), nearpoint(1, {99, 0, 0}));', [linePointsFixture(1), line])).toEqual(["2 0 4"]);
  });

  it("finds nothing farther than maxdist; a point exactly maxdist away is found", () => {
    // houdini-check: a point exactly maxdist away is found.
    const source = 'printf("%d %d %d\\n", nearpoint(1, {2.5, 1, 0}, 1.0), nearpoint(1, {2, 1, 0}, 1), nearpoint(1, {2, 1, 0}, 0.5));';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["-1 2 -1"]);
  });

  it("breaks ties by point number", () => {
    expect(printed('printf("%d\\n", nearpoint(1, {1.5, 0, 0}));', [linePointsFixture(1), line])).toEqual(["1"]);
  });

  it("looks only at the points of ptgroup; an unknown group finds nothing", () => {
    const source = `printf("%d %d %d %d %d\\n", nearpoint(1, "even", {1.1, 0, 0}), nearpoint(1, "even", {1.1, 0, 0}, 0.5),
      nearpoint(1, "last even", {0.2, 0, 0}), nearpoint(1, "l*", {0, 0, 0}), nearpoint(1, "nothing", {0, 0, 0}));`;
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["2 -1 0 4 -1"]);
  });

  it("takes the ptgroup patterns of expandpointgroup: numbers, ranges, *, ^", () => {
    // houdini-check: `*`, the leading `^` and the empty pattern, as in runtime-groups.ts.
    const source = `printf("%d %d %d %d %d %d\\n", nearpoint(1, "3", {0, 0, 0}), nearpoint(1, "2-4:2", {0, 0, 0}),
      nearpoint(1, "* ^0-1", {0, 0, 0}), nearpoint(1, "^even", {0, 0, 0}), nearpoint(1, "even ^0", {0, 0, 0}),
      nearpoint(1, " ", {0, 0, 0}));`;
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["3 2 2 1 2 0"]);
    expect(printed('printf("%d\\n", nearpoints(1, "0-1 last", {0, 0, 0}, 10));', [linePointsFixture(1), line])).toEqual(["{0,1,4}"]);
    expect(printed('float d[]; printf("%d\\n", pcfind(1, "^1-3", "P", {2, 0, 0}, 10, 10, d));', [linePointsFixture(1), line])).toEqual(["{0,4}"]);
  });

  it("searches the run's own input as it came in", () => {
    const result = runSnippet(compileOk("@P.x += 10; i@near = nearpoint(0, {3.2, 0, 0});"), { inputs: [line], runOver: "point" });
    const near = result.geometry.points.attributes.get("near");
    expect(near?.type === "int" ? Array.from(near.values) : undefined).toEqual([3, 3, 3, 3, 3]);
  });

  it("gives -1 for a missing input or a negative maxdist", () => {
    // houdini-check: a negative maxdist finds nothing.
    expect(printed('printf("%d %d %d\\n", nearpoint(2, {0,0,0}), nearpoint(-1, {0,0,0}), nearpoint(1, {0,0,0}, -1));', [linePointsFixture(1), line])).toEqual(["-1 -1 -1"]);
  });

  it("is not a function of parm expressions", () => {
    expect(evaluateExpression("nearpoint(0, {0, 0, 0})").ok).toBe(false);
  });
});

describe("nearpoints", () => {
  it("gives the points within maxdist, nearest first, ties by point number", () => {
    const source = 'printf("%d %d %d\\n", nearpoints(1, {1.5, 0, 0}, 1.6), nearpoints(1, {0, 0, 0}, 100), nearpoints(1, {0, 5, 0}, 1));';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["{1,2,0,3} {0,1,2,3,4} {}"]);
  });

  it("keeps at most maxpts, the nearest", () => {
    // houdini-check: maxpts below 1 finds nothing.
    const source = 'printf("%d %d %d\\n", nearpoints(1, {3.9, 0, 0}, 10, 2), nearpoints(1, {3.9, 0, 0}, 10, 0), nearpoints(1, {0, 0, 0}, 1.0, 9));';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["{4,3} {} {0,1}"]);
  });

  it("looks only at the points of ptgroup", () => {
    const source = 'printf("%d %d\\n", nearpoints(1, "even", {1, 0, 0}, 10), nearpoints(1, "even", {1, 0, 0}, 10, 1));';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["{0,2,4} {0}"]);
  });

  it("gives an empty array for a missing input", () => {
    expect(printed('printf("%d\\n", nearpoints(3, {0, 0, 0}, 1));', [linePointsFixture(1)])).toEqual(["{}"]);
  });
});

describe("pcfind", () => {
  it("finds by P, nearest first, at most maxpoints within radius", () => {
    const source = 'printf("%d %d\\n", pcfind(1, "P", {2.2, 0, 0}, 1.5, 10), pcfind(1, "P", {2.2, 0, 0}, 1.5, 2));';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["{2,3,1} {2,3}"]);
  });

  it("measures on another vector point attribute as the channel", () => {
    // Cd runs backwards: Cd near 0 is point 4.
    expect(printed('printf("%d\\n", pcfind(1, "Cd", {0.2, 0, 0}, 1.5, 10));', [linePointsFixture(1), line])).toEqual(["{4,3}"]);
  });

  it("finds nothing for a channel that is not a vector point attribute", () => {
    // houdini-check: Houdini may measure other channel types too.
    expect(printed('printf("%d %d\\n", pcfind(1, "w", {0, 0, 0}, 9, 9), pcfind(1, "nothing", {0, 0, 0}, 9, 9));', [linePointsFixture(1), line])).toEqual(["{} {}"]);
  });

  it("takes a ptgroup before the channel", () => {
    expect(printed('printf("%d\\n", pcfind(1, "even", "P", {1, 0, 0}, 1.5, 10));', [linePointsFixture(1), line])).toEqual(["{0,2}"]);
  });

  it("fills distances with the distance of each point found, in order", () => {
    // houdini-check: plain distances, not squared.
    const source = 'float d[] = {9, 9, 9, 9, 9}; int a[] = pcfind(1, "P", {2.2, 0, 0}, 1.5, 10, d); printf("%d %g\\n", a, d);';
    expect(printed(source, [linePointsFixture(1), line])).toEqual(["{2,3,1} {0.2,0.8,1.2}"]);
  });

  it("fills distances with a ptgroup, on another channel, and empties them when nothing is found", () => {
    const grouped = 'float d[]; int a[] = pcfind(1, "even", "P", {1, 0, 0}, 1.5, 10, d); printf("%d %g\\n", a, d);';
    expect(printed(grouped, [linePointsFixture(1), line])).toEqual(["{0,2} {1,1}"]);
    const cd = 'float d[]; int a[] = pcfind(1, "Cd", {0.2, 0, 0}, 1.5, 1, d); printf("%d %g\\n", a, d);';
    expect(printed(cd, [linePointsFixture(1), line])).toEqual(["{4} {0.2}"]);
    const none = 'float d[] = {1, 2}; int a[] = pcfind(1, "nothing", {0, 0, 0}, 9, 9, d); printf("%d %d\\n", len(a), len(d));';
    expect(printed(none, [linePointsFixture(1), line])).toEqual(["0 0"]);
  });

  it("refuses distances that are not a writable float array", () => {
    expect(errorsOf('int a[] = pcfind(0, "P", {0,0,0}, 1.0, 4, array(1.0));')[0]).toBe(
      "pcfind() changes its argument 6: it must be a variable, attribute, element or member of type float[]",
    );
    expect(errorsOf('int d[]; int a[] = pcfind(0, "P", {0,0,0}, 1.0, 4, d);')[0]).toMatch(/^no version of pcfind\(\)/);
  });
});

describe("the run's point search", () => {
  it("builds one grid per input and channel", () => {
    const search = pointSearch();
    const inputs = [linePointsFixture(3), line];
    expect(nearpoint(search, inputs, 1, "", [0, 0, 0], Infinity)).toBe(0);
    expect(nearpoints(search, inputs, 1, "even", [1, 0, 0], 5, Infinity)).toEqual([0, 2, 4]);
    expect(nearpoint(search, inputs, 1, "even", [3.9, 0, 0], Infinity)).toBe(4);
    expect(pcfind(search, inputs, 0, "", "P", [2, 0, 0], 1, 9)).toEqual([2, 1]);
    expect(pcfind(search, inputs, 1, "", "Cd", [0, 0, 0], 0, 9)).toEqual([4]);
    expect([...search.grids.keys()]).toEqual(["1\u0000P", "0\u0000P", "1\u0000Cd"]);
    expect(search.grids.get("1\u0000P")).toBe(search.grids.get("1\u0000P"));
  });

  it("leaves the inputs unchanged", () => {
    const before = Array.from(line.points.attributes.get("P")?.type === "vector" ? (line.points.attributes.get("P") as { values: Float32Array }).values : []);
    printed('float d[]; printf("%d %d %d\\n", nearpoints(1, "even", {1, 0, 0}, 10), pcfind(1, "Cd", {0, 0, 0}, 9, 9), pcfind(1, "P", {0, 0, 0}, 9, 9, d));', [linePointsFixture(1), line]);
    const p = line.points.attributes.get("P");
    expect(p?.type === "vector" ? Array.from(p.values) : []).toEqual(before);
    expect(Array.from(line.points.groups.get("even") ?? [])).toEqual([1, 0, 1, 0, 1]);
  });
});

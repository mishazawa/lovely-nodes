import { describe, expect, it } from "vitest";
import { checkGeometry, geometryFromArrays, type ElementClass, type Geometry } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet, type RunResult } from "./run.js";
import { patternMask } from "./runtime-groups.js";
import { compileOk } from "./snippet.test-helpers.js";

function grouped(): Geometry {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0]],
    polygons: [[0, 1, 2], [3, 4, 5]],
    groups: {
      point: { left: [0, 1], left_top: [1, 2], right: [4, 5] },
      primitive: { first: [0] },
      vertex: { corner: [0, 5] },
    },
  });
}

function runWith(source: string, inputs: readonly (Geometry | undefined)[], runOver: ElementClass = "detail"): RunResult {
  const result = runSnippet(compileOk(source), { inputs, runOver });
  expect(result.problems).toEqual([]);
  expect(checkGeometry(result.geometry)).toEqual([]);
  return result;
}

function members(geometry: Geometry, table: "points" | "vertices" | "primitives", name: string): number[] {
  return [...(geometry[table].groups.get(name) ?? [])];
}

describe("inpointgroup and family", () => {
  it("reads membership of any element of any input", () => {
    const result = runWith(
      `printf("%d%d%d ", inpointgroup(0, "left", 0), inpointgroup(0, "left", 2), inpointgroup(0, "nothing", 0));
       printf("%d%d ", inprimgroup(0, "first", 0), inprimgroup(0, "first", 1));
       printf("%d%d ", invertexgroup(0, "corner", 5), invertexgroup(0, "corner", 4));
       printf("%d%d%d", inpointgroup(1, "left", 0), inpointgroup(0, "left", -1), inpointgroup(0, "left", 99));`,
      [grouped()],
    );
    expect(result.log).toEqual(["100 10 10 000"]);
  });

  it("reads the input as it came in, not the run's writes", () => {
    const result = runWith('@group_left = 0; setpointgroup(0, "left", 0, 0); i@in = inpointgroup(0, "left", @ptnum);', [grouped()], "point");
    const id = result.geometry.points.attributes.get("in");
    expect(id?.type === "int" ? [...id.values] : []).toEqual([1, 1, 0, 0, 0, 0]);
  });
});

describe("expandpointgroup and npointsgroup, with patterns", () => {
  const cases: readonly [string, number[]][] = [
    ["left", [0, 1]],
    ["left right", [0, 1, 4, 5]],
    ["left*", [0, 1, 2]],
    ["l?ft", [0, 1]],
    ["*", [0, 1, 2, 3, 4, 5]],
    ["", [0, 1, 2, 3, 4, 5]],
    ["* ^left", [2, 3, 4, 5]],
    ["^left", [2, 3, 4, 5]],
    ["0-2 5", [0, 1, 2, 5]],
    ["4-1", [1, 2, 3, 4]],
    ["0-5:2", [0, 2, 4]],
    ["3-99", [3, 4, 5]],
    ["left* ^1", [0, 2]],
    ["nothing", []],
  ];
  for (const [pattern, expected] of cases) {
    it(`"${pattern}"`, () => {
      // houdini-check: `*`, the empty pattern and a leading `^` select every point first.
      const result = runWith(
        `int pts[] = expandpointgroup(0, ${JSON.stringify(pattern)}); printf("%d %d", len(pts), npointsgroup(0, ${JSON.stringify(pattern)}));`,
        [grouped()],
      );
      expect(result.log).toEqual([`${expected.length} ${expected.length}`]);
      expect([...patternMask(grouped().points, pattern)].flatMap((m, i) => (m === 1 ? [i] : []))).toEqual(expected);
    });
  }

  it("gives the numbers as an int array, per class", () => {
    const result = runWith(
      `int a[] = expandpointgroup(0, "right"); int b[] = expandprimgroup(0, "first 1"); int c[] = expandvertexgroup(0, "corner");
       printf("%d %d %d %d %d %d", a[0], a[1], len(b), c[1], nprimitivesgroup(0, "first"), nverticesgroup(0, "corner 1-2"));`,
      [grouped()],
    );
    expect(result.log).toEqual(["4 5 2 5 1 4"]);
  });

  it("a missing input expands to nothing", () => {
    const result = runWith('printf("%d %d", len(expandpointgroup(1, "*")), npointsgroup(1, "*"));', [grouped()]);
    expect(result.log).toEqual(["0 0"]);
  });

  it("the returned array is the snippet's own", () => {
    const result = runWith(
      'int a[] = expandpointgroup(0, "left"); a[0] = 9; int b[] = expandpointgroup(0, "left"); printf("%d", b[0]);',
      [grouped()],
    );
    expect(result.log).toEqual(["0"]);
  });
});

describe("setpointgroup and family", () => {
  it("sets and clears membership of any element, creating the group", () => {
    const input = grouped();
    const result = runWith(
      `setpointgroup(0, "left", 0, 0); setpointgroup(0, "left", 3, 1); setpointgroup(0, "new", 5, 1);
       setprimgroup(0, "second", 1, 1); setvertexgroup(0, "corner", 1, 0, 1); setvertexgroup(0, "corner", -1, 0, 0);`,
      [input],
    );
    const g = result.geometry;
    expect(members(g, "points", "left")).toEqual([0, 1, 0, 1, 0, 0]);
    expect(members(g, "points", "new")).toEqual([0, 0, 0, 0, 0, 1]);
    expect(members(g, "primitives", "second")).toEqual([0, 1]);
    expect(members(g, "vertices", "corner")).toEqual([0, 0, 0, 1, 0, 1]);
    expect(members(input, "points", "left")).toEqual([1, 1, 0, 0, 0, 0]);
    expect(g.points.groups.get("right")).toBe(input.points.groups.get("right"));
  });

  it("toggle flips membership when the value is non-zero", () => {
    // houdini-check: "toggle" with a zero value does nothing.
    const result = runWith('setpointgroup(0, "left", @ptnum, 1, "toggle"); setpointgroup(0, "right", @ptnum, 0, "toggle");', [grouped()], "point");
    expect(members(result.geometry, "points", "left")).toEqual([0, 0, 1, 1, 1, 1]);
    expect(members(result.geometry, "points", "right")).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it("a set wins over an @group write; it reaches added points; removals come after", () => {
    const result = runWith(
      '@group_left = 1; if (@ptnum == 0) { int p = addpoint(0, {9, 9, 9}); setpointgroup(0, "left", p, 1); setpointgroup(0, "left", 5, 0); removepoint(0, 1); }',
      [grouped()],
      "point",
    );
    expect(members(result.geometry, "points", "left")).toEqual([1, 1, 1, 1, 0, 1]);
  });

  it("another geometry, a missing element or an empty name changes nothing", () => {
    const input = grouped();
    const result = runWith('printf("%d %d %d", setpointgroup(1, "x", 0, 1), setpointgroup(0, "", 0, 1), setpointgroup(0, "y", 99, 1));', [input]);
    expect(result.log).toEqual(["-1 -1 0"]);
    expect(result.geometry.points.groups.has("x")).toBe(false);
    expect(result.geometry.points.groups.has("y")).toBe(false);
  });

  it("are not functions of parm expressions", () => {
    expect(evaluateExpression('npointsgroup(0, "a")').ok).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { geometryFromArrays, linePointsFixture, quadFixture, readAttributeRow, type ElementClass, type Geometry } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet, type RunResult } from "./run.js";
import { compileOk, errorsOf } from "./snippet.test-helpers.js";

function runWith(source: string, inputs: readonly (Geometry | undefined)[], runOver: ElementClass = "point"): RunResult {
  return runSnippet(compileOk(source), { inputs, runOver });
}

function rows(result: RunResult, name: string): unknown[] {
  const attribute = result.geometry.points.attributes.get(name);
  if (attribute === undefined) return expect.fail(`no point attribute ${name}`);
  return Array.from({ length: result.geometry.points.count }, (_, row) => readAttributeRow(attribute, row));
}

const second = geometryFromArrays({
  points: [[0, 5, 0], [0, 6, 0], [0, 7, 0]],
  pointAttributes: {
    w: { type: "float", values: [10.5, 20.5, 30.5] },
    id: { type: "int", values: [7, 8, 9] },
    tag: { type: "string", values: ["a", "b", "c"] },
    uv: { type: "vector2", values: [[1, 2], [3, 4], [5, 6]] },
  },
});

describe("point", () => {
  it("reads an attribute of any point of an input, as the type the context asks", () => {
    const source = `
      v@q = point(1, "P", 2 - @ptnum);
      f@x = point(1, "w", 2 - @ptnum);
      i@n = point(1, "id", 2 - @ptnum);
      s@t = point(1, "tag", 2 - @ptnum);
      u@st = point(1, "uv", 2 - @ptnum);`;
    const result = runWith(source, [linePointsFixture(3), second]);
    expect(result.problems).toEqual([]);
    expect(rows(result, "q")).toEqual([[0, 7, 0], [0, 6, 0], [0, 5, 0]]);
    expect(rows(result, "x")).toEqual([[30.5], [20.5], [10.5]]);
    expect(rows(result, "n")).toEqual([9, 8, 7]);
    expect(rows(result, "t")).toEqual(["c", "b", "a"]);
    expect(rows(result, "st")).toEqual([[5, 6], [3, 4], [1, 2]]);
  });

  it("reads input 0 as it came in, not what the snippet is writing", () => {
    const result = runWith('@P.x += 10; v@q = point(0, "P", 1);', [linePointsFixture(3)]);
    expect(rows(result, "q")).toEqual([[1, 0, 0], [1, 0, 0], [1, 0, 0]]);
    expect(rows(result, "P")).toEqual([[10, 0, 0], [11, 0, 0], [12, 0, 0]]);
  });

  it("takes the attribute name and the point number from expressions", () => {
    const result = runWith('string name = "i" + "d"; i@n = point(1, name, @numpt - 1);', [linePointsFixture(3), second]);
    expect(rows(result, "n")).toEqual([9, 9, 9]);
  });

  it("gives the zero for a missing input, attribute or point", () => {
    const source = `
      v@a = point(1, "nothing", 0); s@b = point(1, "nothing", 0);
      f@c = point(1, "w", -1); f@d = point(1, "w", 3);
      v@e = point(2, "P", 0); v@f = point(-1, "P", 0); v@g = point(9, "P", 0);`;
    const result = runWith(source, [linePointsFixture(1), second]);
    expect(result.problems).toEqual([]);
    for (const name of ["a", "e", "f", "g"]) expect(rows(result, name)).toEqual([[0, 0, 0]]);
    expect(rows(result, "b")).toEqual([""]);
    expect(rows(result, "c")).toEqual([[0]]);
    expect(rows(result, "d")).toEqual([[0]]);
  });

  it("converts between numeric types; strings and numbers do not convert", () => {
    // houdini-check
    const source = `
      i@a = point(1, "w", 0); f@b = point(1, "id", 0);
      f@c = point(1, "P", 0); v@d = point(1, "uv", 1); u@e = point(1, "P", 2);
      v@f = point(1, "w", 0);
      s@g = point(1, "w", 0); f@h = point(1, "tag", 0);`;
    const result = runWith(source, [linePointsFixture(1), second]);
    expect(rows(result, "a")).toEqual([10]);
    expect(rows(result, "b")).toEqual([[7]]);
    expect(rows(result, "c")).toEqual([[0]]);
    expect(rows(result, "d")).toEqual([[3, 4, 0]]);
    expect(rows(result, "e")).toEqual([[0, 7]]);
    expect(rows(result, "f")).toEqual([[10.5, 0, 0]]);
    expect(rows(result, "g")).toEqual([""]);
    expect(rows(result, "h")).toEqual([[0]]);
  });

  it("needs a context to choose the type", () => {
    expect(errorsOf('printf("%g", point(0, "P", 0));')[0]).toMatch(/^ambiguous call point\(int, string, int\)/);
    expect(errorsOf('printf("%g", vector(point(0, "P", 0)));')).toEqual([]);
  });

  it("is not a function of parm expressions", () => {
    const result = evaluateExpression('float(point(0, "w", 0))');
    expect(result.ok).toBe(false);
    expect(result.problems.map((p) => p.message)).toEqual(["unknown function 'point'"]);
  });
});

describe("addpoint", () => {
  it("adds points after the run and gives their numbers", () => {
    const source = `
      for (int i = 0; i < 3; i++) {
        int pt = addpoint(0, set(i, 1, 0));
        printf("%d ", pt);
      }`;
    const input = quadFixture();
    const result = runWith(source, [input], "detail");
    expect(result.problems).toEqual([]);
    expect(result.log).toEqual(["4 5 6 "]);
    expect(result.geometry.points.count).toBe(7);
    expect(rows(result, "P").slice(4)).toEqual([[0, 1, 0], [1, 1, 0], [2, 1, 0]]);
    expect(result.geometry.primitives).toBe(input.primitives);
    expect(result.geometry.vertexPoint).toBe(input.vertexPoint);
    expect(input.points.count).toBe(4);
  });

  it("one point per element: numbers follow the elements, new points are not run over", () => {
    const result = runWith("i@made = addpoint(geoself(), @P + {0, 1, 0}); f@w = 2;", [linePointsFixture(3)]);
    expect(result.geometry.points.count).toBe(6);
    expect(rows(result, "made")).toEqual([3, 4, 5, 0, 0, 0]);
    expect(rows(result, "w")).toEqual([[2], [2], [2], [0], [0], [0]]);
    expect(rows(result, "P")).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]]);
  });

  it("new points get the declared default of a written attribute and are in no group", () => {
    const result = runWith("float @mass = 5; @mass = 6; @group_old = 1; addpoint(0, {9, 9, 9});", [linePointsFixture(1)]);
    expect(rows(result, "mass")).toEqual([[6], [5]]);
    expect([...(result.geometry.points.groups.get("old") ?? [])]).toEqual([1, 0]);
  });

  it("adds nothing to another geometry", () => {
    const input = linePointsFixture(2);
    const result = runWith("i@a = addpoint(1, @P);", [input, second]);
    expect(rows(result, "a")).toEqual([-1, -1]);
    expect(result.geometry.points.count).toBe(2);
  });

  it("a run that fails adds nothing", () => {
    const input = linePointsFixture(2);
    const result = runSnippet(compileOk("addpoint(0, @P); while (1) {}"), { inputs: [input], runOver: "point", loopLimit: 100 });
    expect(result.problems.map((p) => p.severity)).toEqual(["error"]);
    expect(result.geometry).toBe(input);
  });

  it("takes a geometry handle and a vector", () => {
    expect(errorsOf("addpoint(0, 1.5);")[0]).toMatch(/^no version of addpoint\(\) takes \(int, float\)/);
  });
});

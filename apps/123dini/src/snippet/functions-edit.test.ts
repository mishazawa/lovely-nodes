import { describe, expect, it } from "vitest";
import {
  checkGeometry,
  geometryFromArrays,
  linePointsFixture,
  quadFixture,
  readAttributeRow,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet, type RunResult } from "./run.js";
import { compileOk, errorsOf } from "./snippet.test-helpers.js";

function runWith(source: string, input: Geometry, runOver: ElementClass = "detail"): RunResult {
  const result = runSnippet(compileOk(source), { inputs: [input], runOver });
  expect(result.problems).toEqual([]);
  expect(checkGeometry(result.geometry)).toEqual([]);
  return result;
}

function column(geometry: Geometry, elementClass: ElementClass, name: string): unknown[] {
  const table =
    elementClass === "point"
      ? geometry.points
      : elementClass === "vertex"
        ? geometry.vertices
        : elementClass === "primitive"
          ? geometry.primitives
          : geometry.detail;
  const attribute = table.attributes.get(name);
  if (attribute === undefined) return expect.fail(`no ${elementClass} attribute ${name}`);
  return Array.from({ length: table.count }, (_, row) => readAttributeRow(attribute, row));
}

function twoQuads(): Geometry {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
    polygons: [[0, 1, 4, 3], [1, 2, 5, 4]],
    pointAttributes: { id: { type: "int", values: [0, 1, 2, 3, 4, 5] } },
    primitiveAttributes: { name: { type: "string", values: ["left", "right"] } },
    groups: { point: { top: [3, 4, 5] } },
  });
}

describe("setpointattrib and family", () => {
  it("sets any point's attribute, creating it with the value's type", () => {
    const input = linePointsFixture(3);
    const result = runWith(
      `setpointattrib(0, "w", 2, 1.5);
       setpointattrib(0, "n", 0, 7);
       setpointattrib(0, "Cd", 1, {1, 0.5, 0});
       setpointattrib(0, "s", 1, "hi");
       setpointattrib(0, "m", 0, matrix3(1));`,
      input,
    );
    const g = result.geometry;
    expect(column(g, "point", "w")).toEqual([[0], [0], [1.5]]);
    expect(column(g, "point", "n")).toEqual([7, 0, 0]);
    expect(column(g, "point", "Cd")).toEqual([[0, 0, 0], [1, 0.5, 0], [0, 0, 0]]);
    expect(column(g, "point", "s")).toEqual(["", "hi", ""]);
    expect(column(g, "point", "m")[0]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(g.points.attributes.get("n")?.type).toBe("int");
    expect(input.points.attributes.has("w")).toBe(false);
  });

  it("returns the handle; another geometry or a bad class changes nothing", () => {
    const input = linePointsFixture(2);
    const result = runWith(
      `printf("%d %d %d", setpointattrib(0, "a", 0, 1), setpointattrib(1, "b", 0, 1), setattrib(0, "nope", "c", 0, 0, 1));`,
      input,
    );
    expect(result.log).toEqual(["0 -1 -1"]);
    expect(result.geometry.points.attributes.has("b")).toBe(false);
    expect(result.geometry.points.attributes.has("c")).toBe(false);
  });

  it("modes: add, min, max, mult build on the value before them, in queue order", () => {
    const input = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], pointAttributes: { w: { type: "float", values: [2, 2] } } });
    const result = runWith(
      `setpointattrib(0, "w", 0, 3.0, "add");
       setpointattrib(0, "w", 0, 10.0, "mult");
       setpointattrib(0, "w", 1, 1.0, "min");
       setpointattrib(0, "w", 1, 5.0, "max");
       setpointattrib(0, "P", 1, {1, 1, 1}, "add");`,
      input,
    );
    expect(column(result.geometry, "point", "w")).toEqual([[50], [5]]);
    expect(column(result.geometry, "point", "P")).toEqual([[0, 0, 0], [2, 1, 1]]);
  });

  it("accumulates over elements with add", () => {
    const result = runWith('setdetailattrib(0, "total", @ptnum, "add");', linePointsFixture(4), "point");
    expect(column(result.geometry, "detail", "total")).toEqual([6]);
  });

  it("a set wins over an @ write of the same value; a later set over an earlier one", () => {
    // houdini-check: Houdini's order of bound writes and setattrib.
    const result = runWith('f@w = 1; setpointattrib(0, "w", @ptnum, 2.0); setpointattrib(0, "w", 0, 9.0);', linePointsFixture(2), "point");
    expect(column(result.geometry, "point", "w")).toEqual([[9], [2]]);
  });

  it("writes points added in the same run", () => {
    const result = runWith('int pt = addpoint(0, {5, 5, 5}); setpointattrib(0, "w", pt, 4.0);', linePointsFixture(1));
    expect(column(result.geometry, "point", "w")).toEqual([[0], [4]]);
  });

  it("converts numbers to an existing attribute's type; strings and numbers do not convert", () => {
    // houdini-check
    const input = geometryFromArrays({
      points: [[0, 0, 0]],
      pointAttributes: { id: { type: "int", values: [1] }, tag: { type: "string", values: ["a"] } },
    });
    const result = runWith(
      `setpointattrib(0, "id", 0, 2.7); setpointattrib(0, "tag", 0, 5); setpointattrib(0, "P", 0, {1, 2});
       setpointattrib(0, "id", 0, "x");`,
      input,
    );
    expect(column(result.geometry, "point", "id")).toEqual([2]);
    expect(column(result.geometry, "point", "tag")).toEqual(["a"]);
    expect(column(result.geometry, "point", "P")).toEqual([[1, 2, 0]]);
  });

  it("skips elements that do not exist, and creates no attribute for them", () => {
    // houdini-check: whether a set on a missing element still creates the attribute.
    const input = linePointsFixture(2);
    const result = runWith('setpointattrib(0, "w", 5, 1.0); setpointattrib(0, "w", -1, 1.0); setpointattrib(0, "v", 1, 1.0);', input);
    expect(result.geometry.points.attributes.has("w")).toBe(false);
    expect(column(result.geometry, "point", "v")).toEqual([[0], [1]]);
  });

  it("setprimattrib, setvertexattrib (prim + vertex, linear) and setattrib", () => {
    const result = runWith(
      `setprimattrib(0, "name", 1, "mid");
       setvertexattrib(0, "uv", 1, 2, 5.0);
       setvertexattrib(0, "uv", -1, 0, 1.0);
       setvertexattrib(0, "uv", 0, 9, 1.0);
       setattrib(0, "prim", "k", 0, 0, 3);
       setattrib(0, "vertex", "uv", 0, 1, 2.0);
       setattrib(0, "global", "d", 0, 0, {1, 2, 3});
       setattrib(0, "point", "id", 4, 0, 40);`,
      twoQuads(),
    );
    const g = result.geometry;
    expect(column(g, "primitive", "name")).toEqual(["left", "mid"]);
    expect(column(g, "vertex", "uv")).toEqual([[1], [2], [0], [0], [0], [0], [5], [0]]);
    expect(column(g, "primitive", "k")).toEqual([3, 0]);
    expect(column(g, "detail", "d")).toEqual([[1, 2, 3]]);
    expect(column(g, "point", "id")).toEqual([0, 1, 2, 3, 40, 5]);
  });

  it("a run that fails sets nothing", () => {
    const input = linePointsFixture(1);
    const result = runSnippet(compileOk('setpointattrib(0, "w", 0, 1.0); while (1) {}'), { inputs: [input], runOver: "point", loopLimit: 10 });
    expect(result.geometry).toBe(input);
  });

  it("is not a function of parm expressions", () => {
    expect(evaluateExpression('setdetailattrib(0, "a", 1)').ok).toBe(false);
  });
});

describe("addprim, addvertex, addpoint copy", () => {
  it("adds polygons from points, with each overload", () => {
    const input = linePointsFixture(4);
    const result = runWith(
      `int a = addprim(0, "poly");
       int b = addprim(0, "poly", 0, 1, 2);
       int c = addprim(0, "poly", 0, 1, 2, 3);
       int pts[] = {3, 2, 1};
       int d = addprim(0, "poly", pts);
       int e = addprim(0, "poly", 0);
       int f = addprim(0, "poly", 0, 1);
       printf("%d %d %d %d %d %d", a, b, c, d, e, f);`,
      input,
    );
    expect(result.log).toEqual(["0 1 2 3 4 5"]);
    const g = result.geometry;
    expect([...g.primStart]).toEqual([0, 0, 3, 7, 10, 11, 13]);
    expect([...g.vertexPoint]).toEqual([0, 1, 2, 0, 1, 2, 3, 3, 2, 1, 0, 0, 1]);
    expect(input.primitives.count).toBe(0);
  });

  it("builds a polygon with addvertex on new and old points, numbering vertices", () => {
    const input = quadFixture();
    const result = runWith(
      `int pr = addprim(0, "poly");
       int p = addpoint(0, {5, 5, 0});
       printf("%d ", addvertex(0, pr, 0));
       printf("%d ", addvertex(0, pr, 1));
       printf("%d ", addvertex(0, pr, p));
       printf("%d ", addvertex(0, 0, p));`,
      input,
    );
    // The last vertex goes to the old quad: it becomes vertex 4 and shifts the triangle's.
    expect(result.log).toEqual(["4 5 6 4 "]);
    const g = result.geometry;
    expect([...g.primStart]).toEqual([0, 5, 8]);
    expect([...g.vertexPoint]).toEqual([0, 1, 2, 3, 4, 0, 1, 4]);
  });

  it("adds an open polyline for \"polyline\"", () => {
    const result = runWith('int a = addprim(0, "polyline", 0, 1, 2); int b = addprim(0, "poly", 0, 1, 2); printf("%d %d", a, b);', quadFixture());
    expect(result.log).toEqual(["1 2"]);
    expect([...result.geometry.primClosed]).toEqual([1, 0, 1]);
  });

  it("refuses unknown types, missing points and primitives, other geometries", () => {
    const result = runWith(
      `printf("%d %d %d %d %d", addprim(0, "sphere"), addprim(0, "poly", 0, 9),
         addprim(1, "poly"), addvertex(0, 3, 0), addvertex(0, 0, 9));`,
      quadFixture(),
    );
    expect(result.log).toEqual(["-1 -1 -1 -1 -1"]);
    expect(result.geometry.primitives.count).toBe(1);
  });

  it("addpoint(geo, ptnum) copies a point with its attributes and groups", () => {
    const input = twoQuads();
    const result = runWith('int a = addpoint(0, 4); int b = addpoint(0, a); printf("%d %d %d", a, b, addpoint(0, 99));', input);
    expect(result.log).toEqual(["6 7 -1"]);
    const g = result.geometry;
    expect(column(g, "point", "id")).toEqual([0, 1, 2, 3, 4, 5, 4, 4]);
    expect(column(g, "point", "P").slice(6)).toEqual([[1, 1, 0], [1, 1, 0]]);
    expect([...(g.points.groups.get("top") ?? [])]).toEqual([0, 0, 0, 1, 1, 1, 1, 1]);
  });

  it("the copy takes the values after the @ writes", () => {
    // houdini-check
    const result = runWith("@id = @ptnum * 10; if (@ptnum == 0) addpoint(0, 1);", twoQuads(), "point");
    expect(column(result.geometry, "point", "id")[6]).toBe(10);
  });
});

describe("removepoint, removeprim, removevertex", () => {
  it("removeprim with and without its points", () => {
    let g = runWith("removeprim(0, 0, 0);", twoQuads()).geometry;
    expect(g.primitives.count).toBe(1);
    expect(g.points.count).toBe(6);
    expect(column(g, "primitive", "name")).toEqual(["right"]);
    g = runWith("removeprim(0, 0, 1);", twoQuads()).geometry;
    // Points 0 and 3 were only used by the left quad.
    expect(column(g, "point", "id")).toEqual([1, 2, 4, 5]);
    expect([...g.vertexPoint]).toEqual([0, 1, 3, 2]);
  });

  it("removepoint removes primitives it leaves with fewer than 3 vertices, unless told not to", () => {
    // houdini-check: "degenerate" as fewer than 3 vertices.
    let g = runWith("removepoint(0, 0);", twoQuads()).geometry;
    expect(g.primitives.count).toBe(2);
    expect([...g.primStart]).toEqual([0, 3, 7]);
    g = runWith("removepoint(0, 0); removepoint(0, 3);", twoQuads()).geometry;
    expect(column(g, "primitive", "name")).toEqual(["right"]);
    expect(g.points.count).toBe(4);
    g = runWith("removepoint(0, 0, 0); removepoint(0, 3, 0);", twoQuads()).geometry;
    expect([...g.primStart]).toEqual([0, 2, 6]);
  });

  it("removevertex keeps the primitive", () => {
    // houdini-check
    const g = runWith("removevertex(0, 0); removevertex(0, 1); removevertex(0, 2);", twoQuads()).geometry;
    expect([...g.primStart]).toEqual([0, 1, 5]);
    expect(g.points.count).toBe(6);
  });

  it("removes after sets and adds: a point added and removed in one run is gone", () => {
    const g = runWith(
      'int p = addpoint(0, {9, 9, 9}); setpointattrib(0, "id", p, 99); removepoint(0, p); removepoint(0, 1, 0);',
      twoQuads(),
    ).geometry;
    expect(column(g, "point", "id")).toEqual([0, 2, 3, 4, 5]);
  });

  it("each element removes itself: renumbering happens once, after the run", () => {
    const g = runWith("if (@ptnum % 2 == 0) removepoint(0, @ptnum, 0);", twoQuads(), "point").geometry;
    expect(column(g, "point", "id")).toEqual([1, 3, 5]);
  });

  it("returns the number given, or -1 for what does not exist", () => {
    // houdini-check: the return values.
    const result = runWith(
      'printf("%d %d %d %d %d", removepoint(0, 1), removepoint(0, 6), removeprim(0, 1, 0), removeprim(0, 2, 0), removevertex(0, 8));',
      twoQuads(),
    );
    expect(result.log).toEqual(["1 -1 1 -1 -1"]);
  });

  it("checks argument types", () => {
    expect(errorsOf("removeprim(0, 1);")[0]).toMatch(/^no version of removeprim\(\)/);
  });
});

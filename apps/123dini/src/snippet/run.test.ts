import { describe, expect, it } from "vitest";
import {
  checkGeometry,
  cubeFixture,
  geometryFromArrays,
  gridFixture,
  linePointsFixture,
  positions,
  type Attribute,
  type Geometry,
} from "../geometry/index.js";
import { compileSnippet } from "./compile.js";
import { runSnippet } from "./run.js";
import { compileOk, pointColumn, run } from "./snippet-test-helpers.js";

/** A deep copy of every column, to prove a run leaves its input alone. */
function snapshot(geometry: Geometry): unknown {
  const copy = (attribute: Attribute): unknown =>
    attribute.type === "string"
      ? { ...attribute, indices: [...attribute.indices], strings: [...attribute.strings] }
      : { ...attribute, values: [...attribute.values] };
  const table = (attributes: ReadonlyMap<string, Attribute>): unknown =>
    [...attributes.entries()].map(([name, attribute]) => [name, copy(attribute)]);
  return {
    points: table(geometry.points.attributes),
    vertices: table(geometry.vertices.attributes),
    primitives: table(geometry.primitives.attributes),
    detail: table(geometry.detail.attributes),
    vertexPoint: [...geometry.vertexPoint],
    primStart: [...geometry.primStart],
  };
}

describe("runSnippet over points", () => {
  it("@P.y += 1 moves every point of a grid up", () => {
    const grid = gridFixture(3, 3);
    const before = snapshot(grid);
    const result = run("@P.y += 1;", grid);
    const expected = pointColumn("", "P", grid).map((p) => (Array.isArray(p) ? [p[0], 1, p[2]] : p));
    expect(pointColumn("@P.y += 1;", "P", grid)).toEqual(expected);
    expect(snapshot(grid)).toEqual(before);
    expect(checkGeometry(result.geometry)).toEqual([]);
  });

  it("v@Cd = @P creates Cd on the points", () => {
    const grid = gridFixture(2, 2);
    const result = run("v@Cd = @P;", grid);
    const cd = result.geometry.points.attributes.get("Cd");
    expect(cd?.type).toBe("vector");
    expect(pointColumn("v@Cd = @P;", "Cd", grid)).toEqual(pointColumn("", "P", grid));
    expect(grid.points.attributes.has("Cd")).toBe(false);
    expect(checkGeometry(result.geometry)).toEqual([]);
  });

  it("i@id = @ptnum numbers the points", () => {
    expect(pointColumn("i@id = @ptnum;", "id", linePointsFixture(4))).toEqual([0, 1, 2, 3]);
  });

  it("@numpt, @numprim, @numvtx, @elemnum, @numelem", () => {
    const cube = cubeFixture();
    expect(pointColumn("i@a = @numpt * 10000 + @numprim * 100 + @numvtx;", "a", cube)[0]).toBe(8 * 10000 + 6 * 100 + 24);
    expect(pointColumn("i@a = @elemnum * 100 + @numelem;", "a", cube).slice(0, 3)).toEqual([8, 108, 208]);
  });

  // houdini-check: @primnum and @vtxnum read -1 when running over points
  it("@primnum and @vtxnum are -1 over points; @Time and @Frame are 0", () => {
    expect(pointColumn("i@a = @primnum; i@b = @vtxnum;", "a", linePointsFixture(1))).toEqual([-1]);
    expect(pointColumn("f@t = @Time + @Frame + @TimeInc;", "t", linePointsFixture(1))).toEqual([[0]]);
  });

  it("strings: written per element, existing values kept where not overwritten", () => {
    const g = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
      pointAttributes: { name: { type: "string", values: ["a", "b", "c"] } },
    });
    expect(pointColumn('if (@ptnum == 1) s@name = "pt" + s@name;', "name", g)).toEqual(["a", "ptb", "c"]);
    expect(pointColumn('s@label = @ptnum ? "odd" : "zero";', "label", g)).toEqual(["zero", "odd", "odd"]);
  });

  it("an attribute that is read but missing reads its default", () => {
    expect(pointColumn("f@b = f@missing + 1; v@c = v@nothing + 2;", "c", linePointsFixture(2))).toEqual([
      [2, 2, 2],
      [2, 2, 2],
    ]);
    const result = run("f@b = f@missing;", linePointsFixture(1));
    expect(result.geometry.points.attributes.has("missing")).toBe(false);
  });

  it("reads see this element's earlier writes, never other elements'", () => {
    const g = linePointsFixture(3);
    expect(pointColumn("@P.x += 10; f@seen = @P.x;", "seen", g)).toEqual([[10], [11], [12]]);
    const prev = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0]],
      pointAttributes: { n: { type: "int", values: [5, 6] } },
    });
    expect(pointColumn("i@n = i@n * 2;", "n", prev)).toEqual([10, 12]);
  });

  it("written values are stored as float32 and int32", () => {
    expect(pointColumn("f@f = 0.1;", "f", linePointsFixture(1))).toEqual([[Math.fround(0.1)]]);
    const result = run("f@f = 0.1; i@i = 3;", linePointsFixture(1));
    expect(result.geometry.points.attributes.get("f")).toMatchObject({ values: expect.any(Float32Array) });
    expect(result.geometry.points.attributes.get("i")).toMatchObject({ values: expect.any(Int32Array) });
  });
});

describe("the input is never changed; unwritten columns are shared", () => {
  it("shares untouched attributes and tables by identity", () => {
    const g = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0]],
      polygons: [[0, 1, 0]],
      pointAttributes: { keep: { type: "float", values: [1, 2] }, n: { type: "int", values: [1, 2] } },
      primitiveAttributes: { prim: { type: "int", values: [7] } },
    });
    const before = snapshot(g);
    const result = run("i@n += @ptnum; f@x = f@keep;", g);
    const out = result.geometry;
    expect(out.points.attributes.get("keep")).toBe(g.points.attributes.get("keep"));
    expect(out.points.attributes.get("P")).toBe(g.points.attributes.get("P"));
    expect(out.points.attributes.get("n")).not.toBe(g.points.attributes.get("n"));
    expect(out.primitives).toBe(g.primitives);
    expect(out.vertices).toBe(g.vertices);
    expect(out.vertexPoint).toBe(g.vertexPoint);
    expect(snapshot(g)).toEqual(before);
  });

  it("an output column is a copy, not the input's array", () => {
    const g = linePointsFixture(2);
    const result = run("@P.z = 5;", g);
    const pIn = positions(g);
    const pOut = positions(result.geometry);
    expect(pOut.values).not.toBe(pIn.values);
    expect([...pIn.values]).toEqual([0, 0, 0, 1, 0, 0]);
  });
});

describe("run-time problems", () => {
  it("an input attribute of another type than the binding: the input comes back unchanged", () => {
    const g = geometryFromArrays({
      points: [[0, 0, 0]],
      pointAttributes: { mass: { type: "int", values: [3] } },
    });
    const source = "@mass = 2.5;";
    const result = runSnippet(compileOk(source), { inputs: [g], runOver: "point" });
    expect(result.geometry).toBe(g);
    expect(result.problems.map((p) => p.message)).toEqual([
      "@mass is bound as float, but the input's point attribute mass is int",
    ]);
    const problem = result.problems[0];
    expect(problem === undefined ? "" : source.slice(problem.range.start.offset, problem.range.end.offset)).toBe("@mass");
  });

  it("no input", () => {
    const result = runSnippet(compileOk("@P.y = 1;"), { inputs: [], runOver: "point" });
    expect(result.problems.map((p) => p.message)).toEqual(["the snippet needs an input geometry"]);
  });

  it("classes other than points come later", () => {
    const g = linePointsFixture(1);
    const result = runSnippet(compileOk("@P.y = 1;"), { inputs: [g], runOver: "primitive" });
    expect(result.geometry).toBe(g);
    expect(result.problems.map((p) => p.message)).toEqual(["running over primitive is not supported yet"]);
  });
});

describe("performance", () => {
  it("1,000,000 points of @P.y += 1 in well under 2 s", () => {
    const g = linePointsFixture(1_000_000);
    const compiled = compileSnippet("@P.y += 1;");
    if (!compiled.ok) return expect.fail("does not compile");
    runSnippet(compiled.program, { inputs: [linePointsFixture(1000)], runOver: "point" });
    const start = Date.now();
    const result = runSnippet(compiled.program, { inputs: [g], runOver: "point" });
    const elapsed = Date.now() - start;
    expect(positions(result.geometry).values[999_999 * 3 + 1]).toBe(1);
    expect(elapsed).toBeLessThan(2000);
  });
});

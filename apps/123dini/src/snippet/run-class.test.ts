import { describe, expect, it } from "vitest";
import {
  attributeRowCount,
  cubeFixture,
  geometryFromArrays,
  quadFixture,
  readAttributeRow,
  type AttributeValue,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";
import { compileOk } from "./snippet.test-helpers.js";
import { runSnippet } from "./run.js";

/** Runs `source` over `runOver` and gives every row of attribute `name` on that class. */
function columnOver(source: string, runOver: ElementClass, name: string, geometry: Geometry): AttributeValue[] {
  const result = runSnippet(compileOk(source), { inputs: [geometry], runOver });
  expect(result.problems).toEqual([]);
  const table = runOver === "point" ? result.geometry.points : runOver === "vertex" ? result.geometry.vertices : runOver === "primitive" ? result.geometry.primitives : result.geometry.detail;
  const attribute = table.attributes.get(name);
  if (attribute === undefined) return expect.fail(`no ${runOver} attribute ${name}`);
  return Array.from({ length: attributeRowCount(attribute) }, (_, row) => readAttributeRow(attribute, row));
}

const INDEXES = "i@e = @elemnum; i@pt = @ptnum; i@prim = @primnum; i@vtx = @vtxnum; i@nv = @numvtx; i@ne = @numelem;";

function indexes(runOver: ElementClass, geometry: Geometry): number[][] {
  const names = ["e", "pt", "prim", "vtx", "nv", "ne"];
  const columns = names.map((name) => columnOver(INDEXES, runOver, name, geometry) as number[]);
  return (columns[0] as number[]).map((_, row) => columns.map((column) => column[row] as number));
}

describe("element values per class", () => {
  // houdini-check: a point's @primnum/@vtxnum are its lowest-numbered vertex and that vertex's primitive
  it("points: the point, a vertex wired to it and its primitive", () => {
    expect(indexes("point", cubeFixture())).toEqual([
      [0, 0, 0, 0, 4, 8],
      [1, 1, 0, 3, 4, 8],
      [2, 2, 0, 1, 4, 8],
      [3, 3, 0, 2, 4, 8],
      [4, 4, 1, 4, 4, 8],
      [5, 5, 1, 5, 4, 8],
      [6, 6, 1, 7, 4, 8],
      [7, 7, 1, 6, 4, 8],
    ]);
  });

  it("vertices: the vertex, its point and its primitive", () => {
    const rows = indexes("vertex", cubeFixture());
    expect(rows).toHaveLength(24);
    expect(rows.slice(0, 5)).toEqual([
      [0, 0, 0, 0, 4, 24],
      [1, 2, 0, 1, 4, 24],
      [2, 3, 0, 2, 4, 24],
      [3, 1, 0, 3, 4, 24],
      [4, 4, 1, 4, 4, 24],
    ]);
  });

  // houdini-check: a primitive's @vtxnum is its 0th vertex as a linear index
  it("primitives: the primitive, its 0th vertex and that vertex's point", () => {
    expect(indexes("primitive", cubeFixture())).toEqual([
      [0, 0, 0, 0, 4, 6],
      [1, 4, 1, 4, 4, 6],
      [2, 0, 2, 8, 4, 6],
      [3, 1, 3, 12, 4, 6],
      [4, 0, 4, 16, 4, 6],
      [5, 2, 5, 20, 4, 6],
    ]);
  });

  // houdini-check: the detail's @ptnum/@primnum/@vtxnum are -1
  it("detail: one element; @numvtx counts all vertices", () => {
    expect(indexes("detail", cubeFixture())).toEqual([[0, -1, -1, -1, 24, 1]]);
    expect(columnOver("i@n = @numpt * 100 + @numprim;", "detail", "n", cubeFixture())).toEqual([806]);
  });
});

/** A quad with an attribute on every class, plus `c` on both vertices and points. */
function layered(): Geometry {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    polygons: [[0, 1, 2, 3]],
    pointAttributes: { pa: { type: "float", values: [1, 2, 3, 4] }, c: { type: "float", values: [50, 50, 50, 50] } },
    vertexAttributes: { va: { type: "float", values: [10, 20, 30, 40] }, c: { type: "float", values: [5, 6, 7, 8] } },
    primitiveAttributes: { qa: { type: "float", values: [100] } },
    detailAttributes: { da: { type: "float", values: [1000] } },
  });
}

describe("reads look the name up in the run class's order", () => {
  it("vertices see vertex, point, primitive and detail attributes; the vertex one first", () => {
    expect(columnOver("f@out = f@va + f@pa + f@qa + f@da;", "vertex", "out", layered())).toEqual([[1111], [1122], [1133], [1144]]);
    expect(columnOver("f@out = f@c;", "vertex", "out", layered())).toEqual([[5], [6], [7], [8]]);
  });

  it("points see point and detail attributes, not primitive or vertex ones", () => {
    expect(columnOver("f@out = f@pa + f@da + f@qa + f@va;", "point", "out", layered())).toEqual([[1001], [1002], [1003], [1004]]);
  });

  it("primitives see primitive and detail attributes, not point ones", () => {
    expect(columnOver("f@out = f@qa + f@da + f@pa;", "primitive", "out", layered())).toEqual([[1100]]);
  });

  it("the detail sees only detail attributes", () => {
    expect(columnOver("f@out = f@da + f@pa;", "detail", "out", layered())).toEqual([[1000]]);
  });

  it("writing a name found on another class creates it on the run-over class and leaves the other alone", () => {
    const g = layered();
    const result = runSnippet(compileOk("f@pa += 0.5;"), { inputs: [g], runOver: "vertex" });
    expect(result.problems).toEqual([]);
    const vertexPa = result.geometry.vertices.attributes.get("pa");
    expect(vertexPa === undefined ? [] : [0, 1, 2, 3].map((row) => readAttributeRow(vertexPa, row))).toEqual([[1.5], [2.5], [3.5], [4.5]]);
    expect(result.geometry.points.attributes.get("pa")).toBe(g.points.attributes.get("pa"));
  });

  it("writes over primitives and detail land on those tables", () => {
    expect(columnOver("i@id = @primnum * 2;", "primitive", "id", cubeFixture())).toEqual([0, 2, 4, 6, 8, 10]);
    expect(columnOver('s@label = "all";', "detail", "label", quadFixture())).toEqual(["all"]);
  });

  it("a found attribute of another type is a problem", () => {
    const result = runSnippet(compileOk("i@qa = 1;"), { inputs: [layered()], runOver: "primitive" });
    expect(result.problems.map((p) => p.message)).toEqual(["@qa is bound as int, but the input's primitive attribute qa is float"]);
  });
});

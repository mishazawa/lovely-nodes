import { describe, expect, it } from "vitest";
import { geometryFromArrays, linePointsFixture, readAttributeRow, type Geometry } from "../geometry/index.js";
import { runSnippet, type RunResult } from "./run.js";
import { compileOk, errorsOf } from "./snippet.test-helpers.js";

/** Runs over the one point of input 0, with `shape` as input 1. */
function runWith(source: string, inputs: readonly (Geometry | undefined)[] = [linePointsFixture(1), shape]): RunResult {
  return runSnippet(compileOk(source), { inputs, runOver: "point" });
}

/** Point attribute `name` of the first point of a run that had no problems. */
function value(result: RunResult, name: string): unknown {
  expect(result.problems).toEqual([]);
  const attribute = result.geometry.points.attributes.get(name);
  if (attribute === undefined) return expect.fail(`no point attribute ${name}`);
  return readAttributeRow(attribute, 0);
}

function read(source: string, name = "r"): unknown {
  return value(runWith(source), name);
}

/** A triangle and a quad sharing an edge: 5 points, 7 vertices, 2 primitives. */
const shape = shapeGeometry();

function shapeGeometry(): Geometry {
  return geometryFromArrays({
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [2, 0, 0],
      [2, 1, 0],
    ],
    polygons: [
      [0, 1, 2],
      [1, 3, 4, 2],
    ],
    pointAttributes: { id: { type: "int", values: [10, 11, 12, 13, 14] } },
    vertexAttributes: {
      uv: {
        type: "vector2",
        values: [
          [0, 0],
          [1, 0],
          [0, 1],
          [10, 0],
          [11, 0],
          [12, 0],
          [13, 0],
        ],
      },
      corner: { type: "int", values: [0, 1, 2, 0, 1, 2, 3] },
    },
    primitiveAttributes: {
      name: { type: "string", values: ["tri", "quad"] },
      Cd: {
        type: "vector",
        values: [
          [1, 0, 0],
          [0, 1, 0],
        ],
      },
    },
    detailAttributes: {
      scale: { type: "float", values: [2.5] },
      xform: { type: "matrix", values: [[1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 3, 0, 4, 5, 6, 1]] },
      label: { type: "string", values: ["shape"] },
    },
    groups: { point: { top: [2, 4] }, primitive: { quads: [1] }, vertex: { firsts: [0, 3] } },
  });
}

describe("prim", () => {
  it("reads an attribute of any primitive, as the type the context asks", () => {
    expect(read('s@r = prim(1, "name", 1);')).toBe("quad");
    expect(read('v@r = prim(1, "Cd", 1);')).toEqual([0, 1, 0]);
    expect(read('f@r = prim(1, "Cd", 0);')).toEqual([1]);
  });

  it("gives the zero for a missing primitive, attribute or input", () => {
    expect(read('v@r = prim(1, "Cd", 2);')).toEqual([0, 0, 0]);
    expect(read('s@r = prim(1, "name", -1);')).toBe("");
    expect(read('v@r = prim(1, "nothing", 0);')).toEqual([0, 0, 0]);
    expect(read('v@r = prim(2, "Cd", 0);')).toEqual([0, 0, 0]);
  });
});

describe("vertex", () => {
  it("reads by linear vertex number", () => {
    expect(read('u@r = vertex(1, "uv", 4);')).toEqual([11, 0]);
    expect(read('i@r = vertex(1, "corner", 6);')).toBe(3);
  });

  it("reads by primitive and corner", () => {
    expect(read('u@r = vertex(1, "uv", 1, 0);')).toEqual([10, 0]);
    expect(read('u@r = vertex(1, "uv", 0, 2);')).toEqual([0, 1]);
    expect(read('i@r = vertex(1, "corner", 1, 3);')).toBe(3);
  });

  it("gives the zero out of range", () => {
    // houdini-check: primnum -1 is out of range here, not a linear vertex number.
    expect(read('u@r = vertex(1, "uv", 7);')).toEqual([0, 0]);
    expect(read('u@r = vertex(1, "uv", 0, 3);')).toEqual([0, 0]);
    expect(read('u@r = vertex(1, "uv", 2, 0);')).toEqual([0, 0]);
    expect(read('u@r = vertex(1, "uv", -1, 0);')).toEqual([0, 0]);
    expect(read('u@r = vertex(1, "uv", 1, -1);')).toEqual([0, 0]);
  });
});

describe("detail", () => {
  it("reads the detail, with or without the ignored element number", () => {
    expect(read('f@r = detail(1, "scale");')).toEqual([2.5]);
    expect(read('f@r = detail(1, "scale", 99);')).toEqual([2.5]);
    expect(read('s@r = detail(1, "label");')).toBe("shape");
    expect(read('4@r = detail(1, "xform");')).toEqual([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 3, 0, 4, 5, 6, 1]);
    expect(read('v@r = detail(1, "xform");')).toEqual([1, 0, 0]);
  });

  it("gives the zero for a missing attribute or input", () => {
    expect(read('f@r = detail(1, "nothing");')).toEqual([0]);
    expect(read('f@r = detail(3, "scale");')).toEqual([0]);
  });
});

describe("attrib", () => {
  it("reads any class by its name", () => {
    expect(read('i@r = attrib(1, "point", "id", 3);')).toBe(13);
    expect(read('s@r = attrib(1, "prim", "name", 0);')).toBe("tri");
    expect(read('s@r = attrib(1, "primitive", "name", 1);')).toBe("quad");
    expect(read('u@r = attrib(1, "vertex", "uv", 5);')).toEqual([12, 0]);
    expect(read('f@r = attrib(1, "detail", "scale", 0);')).toEqual([2.5]);
    expect(read('f@r = attrib(1, "global", "scale", 42);')).toEqual([2.5]);
  });

  it("reads groups as int attributes", () => {
    expect(read('i@r = attrib(1, "pointgroup", "top", 4);')).toBe(1);
    expect(read('i@r = attrib(1, "pointgroup", "top", 3);')).toBe(0);
    expect(read('i@r = attrib(1, "primgroup", "quads", 1);')).toBe(1);
    expect(read('f@r = attrib(1, "vertexgroup", "firsts", 3);')).toEqual([1]);
    expect(read('i@r = attrib(1, "pointgroup", "nothing", 0);')).toBe(0);
  });

  it("gives the zero for an unknown class or a missing element", () => {
    expect(read('i@r = attrib(1, "points", "id", 0);')).toBe(0);
    expect(read('i@r = attrib(1, "point", "id", 5);')).toBe(0);
    expect(read('i@r = attrib(1, "pointgroup", "top", 9);')).toBe(0);
  });
});

describe("npoints, nprimitives, nvertices", () => {
  it("count the elements of an input; 0 for a missing one", () => {
    const result = runWith(
      "i@a = npoints(1); i@b = nprimitives(1); i@c = nvertices(1); i@d = npoints(0); i@e = npoints(2); i@f = nvertices(-1);",
    );
    expect(["a", "b", "c", "d", "e", "f"].map((n) => value(result, n))).toEqual([5, 2, 7, 1, 0, 0]);
  });
});

describe("hasattrib and the has<class>attrib family", () => {
  it("say whether an attribute exists on a class", () => {
    const result = runWith(`
      i@a = haspointattrib(1, "id"); i@b = haspointattrib(1, "name");
      i@c = hasprimattrib(1, "name"); i@d = hasvertexattrib(1, "uv"); i@e = hasdetailattrib(1, "scale");
      i@f = hasattrib(1, "primitive", "Cd"); i@g = hasattrib(1, "pointgroup", "top"); i@h = hasattrib(1, "points", "id");
      i@i = haspointattrib(2, "P");`);
    expect(["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((n) => value(result, n))).toEqual([
      1, 0, 1, 1, 1, 1, 1, 0, 0,
    ]);
  });
});

describe("attribtype and attribsize", () => {
  it("give Houdini's type codes: -1 missing, 0 int, 1 float or tuple, 2 string", () => {
    const result = runWith(`
      i@a = pointattribtype(1, "id"); i@b = pointattribtype(1, "P"); i@c = primattribtype(1, "name");
      i@d = vertexattribtype(1, "uv"); i@e = detailattribtype(1, "xform"); i@f = attribtype(1, "point", "nothing");
      i@g = attribtype(1, "pointgroup", "top"); i@h = attribtype(1, "nonsense", "P");`);
    // houdini-check: a group's type code (g).
    expect(["a", "b", "c", "d", "e", "f", "g", "h"].map((n) => value(result, n))).toEqual([0, 1, 2, 1, 1, -1, 0, -1]);
  });

  it("give the number of components; 0 when missing", () => {
    const result = runWith(`
      i@a = pointattribsize(1, "P"); i@b = pointattribsize(1, "id"); i@c = primattribsize(1, "name");
      i@d = vertexattribsize(1, "uv"); i@e = detailattribsize(1, "xform"); i@f = attribsize(1, "prim", "Cd");
      i@g = attribsize(1, "vertex", "nothing"); i@h = attribsize(1, "primgroup", "quads");`);
    expect(["a", "b", "c", "d", "e", "f", "g", "h"].map((n) => value(result, n))).toEqual([3, 1, 1, 2, 16, 3, 0, 1]);
  });
});

describe("string geometry handles", () => {
  it('"opinput:N" reads input N in every read function', () => {
    const result = runWith(`
      i@a = point("opinput:1", "id", 2); s@b = prim("opinput:1", "name", 1);
      u@c = vertex("opinput:1", "uv", 1, 1); u@d = vertex("opinput:1", "uv", 2);
      f@e = detail("opinput:1", "scale"); f@f = detail("opinput:1", "scale", 0);
      i@g = attrib("opinput:1", "point", "id", 4); i@h = npoints("opinput:1"); i@i = nprimitives("opinput:1");
      i@j = nvertices("opinput:1"); i@k = haspointattrib("opinput:1", "id"); i@l = hasattrib("opinput:1", "prim", "Cd");
      i@m = pointattribtype("opinput:1", "id"); i@n = attribtype("opinput:1", "detail", "label");
      i@o = pointattribsize("opinput:1", "P"); i@p = attribsize("opinput:1", "vertex", "uv");
      i@q = npoints("opinput:0");`);
    const names = "abcdefghijklmnopq".split("");
    expect(names.map((n) => value(result, n))).toEqual([
      12,
      "quad",
      [11, 0],
      [0, 1],
      [2.5],
      [2.5],
      14,
      5,
      2,
      7,
      1,
      1,
      0,
      2,
      3,
      2,
      1,
    ]);
  });

  it("takes the handle from an expression", () => {
    expect(read('string geo = "opinput:" + "1"; i@r = npoints(geo);')).toBe(5);
  });

  it("an unconnected input, a malformed handle or a file name read as missing", () => {
    // houdini-check: Houdini reads any other string as a file; we have no files.
    const result = runWith(`
      i@a = npoints("opinput:2"); i@b = npoints("opinput:"); i@c = npoints("opinput: 1");
      i@d = npoints("box.bgeo"); i@e = npoints(""); v@f = point("opinput:-1", "P", 0);`);
    expect(["a", "b", "c", "d", "e", "f"].map((n) => value(result, n))).toEqual([0, 0, 0, 0, 0, [0, 0, 0]]);
  });

  it('"op:/path" stops the run with a problem saying to wire the node into an input', () => {
    const input = linePointsFixture(1);
    const result = runWith('f@w = 1; v@q = point("op:/obj/geo1/box1", "P", 0);', [input, shape]);
    expect(result.geometry).toBe(input);
    expect(result.problems.map((p) => [p.severity, p.message])).toEqual([
      [
        "error",
        'cannot read geometry "op:/obj/geo1/box1": a snippet reads only its node\'s inputs; wire that node into an input and read it as "opinput:N" or N',
      ],
    ]);
  });

  it("a string handle is a string: no other type converts to it", () => {
    expect(errorsOf("i@r = npoints(1.5);")[0]).toMatch(/^no version of npoints\(\) takes \(float\)/);
  });

  it("leaves the inputs unchanged", () => {
    runWith(
      'i@a = npoints("opinput:1"); s@b = prim(1, "name", 0); u@c = vertex(1, "uv", 0, 0); f@d = attrib(1, "pointgroup", "top", 2);',
    );
    expect(shape).toEqual(shapeGeometry());
  });
});

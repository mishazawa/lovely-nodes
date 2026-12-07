import { describe, expect, it } from "vitest";
import { linePointsFixture } from "../geometry/index.js";
import { pointColumn, pointValue, printed, typeOfLast } from "./snippet-test-helpers.js";

/** What `printf("%g", <expression>)` prints after `setup`. */
function shown(setup: string, expression: string, conversion = "%g"): string {
  const log = printed(`${setup} printf("${conversion}", ${expression});`);
  return log[0] ?? "";
}

describe("array declarations and literals", () => {
  it.each([
    ["float a[] = {1, 2.5};", "a", "{1,2.5}"],
    ["int[] b = {1, 2, 3};", "b", "{1,2,3}"],
    ["vector v = 1, arr[] = {{1,2,3},{4,5,6}};", "arr", "{{1,2,3},{4,5,6}}"],
    ["float a[4];", "a", "{}"],
    ["string s[] = {'a', \"b\"};", "s", "{a,b}"],
    ["int e[] = {};", "e", "{}"],
  ])("%s", (setup, name, expected) => {
    expect(shown(setup, name, name === "s" ? "%s" : "%g")).toBe(expected);
  });

  it("scalars in a vector array literal become vectors of copies", () => {
    expect(shown("vector a[] = {1, 2, 3};", "a")).toBe("{{1,1,1},{2,2,2},{3,3,3}}");
  });

  it("matrices in arrays", () => {
    expect(shown("matrix2 m[] = {{1,2,3,4}, 1};", "m")).toBe("{{1,2,3,4},{1,0,0,1}}");
  });

  // houdini-check: a list with no array context is a vector or matrix when its count fits, else an array.
  it("a list that cannot be a vector or matrix is an array of its common type", () => {
    expect(typeOfLast("({1, 2, 3, 4, 5});")).toBe("int[]");
    expect(typeOfLast("({1, 2.5, 3, 4, 5});")).toBe("float[]");
    expect(typeOfLast('({"a", "b"});')).toBe("string[]");
    expect(typeOfLast("({{1,2,3},{4,5,6}});")).toBe("vector[]");
    expect(typeOfLast("({1, 2, 3});")).toBe("vector");
  });

  it("float to int elements truncate (with a warning), as assignment does", () => {
    expect(shown("int a[] = {1.7, -2.7};", "a")).toBe("{1,-2}");
  });
});

describe("array()", () => {
  it("builds at run time from any expressions", () => {
    expect(shown("float x = 2; float a[] = array(x, x * 2, 7);", "a")).toBe("{2,4,7}");
  });

  it("takes its element type from the arguments: int and float give float, scalars and vectors give vectors", () => {
    expect(typeOfLast("array(1, 2);")).toBe("int[]");
    expect(typeOfLast("array(1, 2.5);")).toBe("float[]");
    expect(typeOfLast("array(1, {0, 1, 0}, 0);")).toBe("vector[]");
    expect(typeOfLast("array({1, 2}, {1, 2, 3});")).toBe("vector[]");
    expect(typeOfLast('array("a");')).toBe("string[]");
  });

  it("takes its element type from the context", () => {
    expect(shown("vector a[] = array(1, 2);", "a")).toBe("{{1,1,1},{2,2,2}}");
    expect(typeOfLast("vector(array(1, 2));")).toBe("vector[]");
    expect(shown("int a[] = array();", "len(a)", "%d")).toBe("0");
  });
});

describe("indexing", () => {
  const setup = "int a[] = {10, 20, 30};";

  it("reads, with negative indexes counting from the end", () => {
    expect(shown(setup, "a[0]")).toBe("10");
    expect(shown(setup, "a[2]")).toBe("30");
    expect(shown(setup, "a[-1]")).toBe("30");
    expect(shown(setup, "a[-3]")).toBe("10");
  });

  it("out of range reads give the zero of the element type", () => {
    expect(shown(setup, "a[3]")).toBe("0");
    expect(shown(setup, "a[-4]")).toBe("0");
    expect(shown("string s[] = {'x'};", "s[5]", "[%s]")).toBe("[]");
    expect(shown("vector v[] = {};", "v[1]")).toBe("{0,0,0}");
  });

  it("writes in place; past the end grows the array with zeros", () => {
    expect(shown(`${setup} a[1] = 5;`, "a")).toBe("{10,5,30}");
    expect(shown(`${setup} a[5] = 1;`, "a")).toBe("{10,20,30,0,0,1}");
    expect(shown("string s[]; s[2] = 'c';", "s", "%s")).toBe("{,,c}");
  });

  it("writes with a negative index count from the end", () => {
    expect(shown(`${setup} a[-1] = 7;`, "a")).toBe("{10,20,7}");
  });

  // houdini-check: the docs do not say what a write before the start does; it is ignored.
  it("a negative write before the start is ignored", () => {
    expect(shown(`${setup} a[-4] = 7;`, "a")).toBe("{10,20,30}");
  });

  it("compound assignments, ++ and component writes on elements", () => {
    expect(shown(`${setup} a[0] += 5; a[1]++; a[2] *= 2;`, "a")).toBe("{15,21,60}");
    expect(shown(`${setup} int old = a[0]++;`, "old")).toBe("10");
    expect(shown("vector v[] = {1, 2}; v[1].y = 9; v[0][2] += 1;", "v")).toBe("{{1,1,2},{2,9,2}}");
    expect(shown("matrix3 m[]; m[1][2][0] = 5;", "m[1]")).toBe("{0,0,0,0,0,0,5,0,0}");
  });

  it("a float index is truncated with a warning", () => {
    expect(shown(setup, "a[1.9]")).toBe("20");
  });

  it("reads vector components of elements", () => {
    expect(shown("vector v[] = {{1,2,3}};", "v[0].z")).toBe("3");
    expect(shown("vector v[] = {{1,2,3}};", "v[0][1]")).toBe("2");
  });
});

describe("value semantics", () => {
  it("assignment copies: changing the copy leaves the original", () => {
    expect(shown("int a[] = {1, 2}; int b[] = a; b[0] = 9; b[3] = 1;", "a")).toBe("{1,2}");
    expect(shown("int a[] = {1, 2}; int b[]; b = a; b[0] = 9;", "a")).toBe("{1,2}");
    expect(shown("int a[] = {1, 2}; int b[] = a; a[0] = 9;", "b")).toBe("{1,2}");
  });

  it("vector elements are values too", () => {
    expect(shown("vector a[] = {1}; vector v = a[0]; v.x = 5;", "a")).toBe("{{1,1,1}}");
    expect(shown("vector a[] = {1}; vector b[] = a; b[0].x = 5;", "a")).toBe("{{1,1,1}}");
  });

  it("each element gets its own run: arrays do not leak between elements", () => {
    const g = linePointsFixture(3);
    expect(pointColumn("int a[] = {1}; a[@ptnum + 1] = @ptnum; i@n = len(a);", "n", g)).toEqual([2, 3, 4]);
  });
});

describe("slices", () => {
  const setup = "int a[] = {0, 1, 2, 3, 4, 5};";
  it.each([
    ["a[0:2]", "{0,1}"],
    ["a[-2:]", "{4,5}"],
    ["a[:]", "{0,1,2,3,4,5}"],
    ["a[::-1]", "{5,4,3,2,1,0}"],
    ["a[1::2]", "{1,3,5}"],
    ["a[4:1:-1]", "{4,3,2}"],
    ["a[-1:-4:-2]", "{5,3}"],
    ["a[2:100]", "{2,3,4,5}"],
    ["a[-100:2]", "{0,1}"],
    ["a[4:2]", "{}"],
    ["a[100:]", "{}"],
  ])("%s", (expression, expected) => {
    expect(shown(setup, expression)).toBe(expected);
  });

  // houdini-check: Python raises on a zero step; we give an empty array.
  it("a step of 0 gives an empty array", () => {
    expect(shown(setup, "a[::0]")).toBe("{}");
  });

  it("a slice is a new array", () => {
    expect(shown(`${setup} int b[] = a[1:3]; b[0] = 9;`, "a")).toBe("{0,1,2,3,4,5}");
  });
});

describe("len and set", () => {
  it("len of arrays", () => {
    expect(shown("vector v[] = {1, 2, 3};", "len(v)", "%d")).toBe("3");
    expect(shown("string s[];", "len(s)", "%d")).toBe("0");
  });

  it("vectors and matrices to float arrays and back", () => {
    expect(shown("float f[] = set({1, 2, 3});", "f")).toBe("{1,2,3}");
    expect(shown("float x[] = {1, 2}; vector v = set(x);", "v")).toBe("{1,2,2}");
    expect(shown("float x[] = {1, 2, 3, 4}; vector2 v = set(x);", "v")).toBe("{1,2}");
    expect(shown("float x[]; vector v = set(x);", "v")).toBe("{0,0,0}");
    expect(shown("float x[] = {1, 2, 3, 4}; matrix2 m = set(x);", "m")).toBe("{1,2,3,4}");
    expect(shown("float f[] = set(matrix2(2));", "f")).toBe("{2,0,0,2}");
  });

  it("matrices to rows and back", () => {
    expect(shown("vector r[] = set(matrix3(1));", "r")).toBe("{{1,0,0},{0,1,0},{0,0,1}}");
    expect(shown("vector r[] = {{1,2,3},{4,5,6}}; matrix3 m = set(r);", "m")).toBe("{1,2,3,4,5,6,4,5,6}");
    expect(shown("vector4 r[] = set(matrix(1)); matrix m = set(r);", "m")).toBe("{1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1}");
  });

  it("an array result in an attribute", () => {
    expect(pointValue("float x[] = {1, 2}; v@P = set(x);", "P")).toEqual([1, 2, 2]);
  });
});

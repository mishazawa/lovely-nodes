import { describe, expect, it } from "vitest";
import type { SnippetProblem } from "./problems.js";
import { errorsOf, problemsOf, typeOfLast } from "./snippet-test-helpers.js";

function onlyError(source: string): { message: string; text: string } {
  const errors = problemsOf(source).filter((p) => p.severity === "error");
  expect(errors.map((e) => e.message)).toHaveLength(1);
  const error = errors[0] as SnippetProblem;
  return { message: error.message, text: source.slice(error.range.start.offset, error.range.end.offset) };
}

describe("array typing", () => {
  it("types of array expressions", () => {
    expect(typeOfLast("int a[]; a;")).toBe("int[]");
    expect(typeOfLast("vector a[]; a[0];")).toBe("vector");
    expect(typeOfLast("vector a[]; a[0].x;")).toBe("float");
    expect(typeOfLast("matrix3 a[]; a[0][1];")).toBe("vector");
    expect(typeOfLast("string a[]; a[1:];")).toBe("string[]");
    expect(typeOfLast("string s; s[0];")).toBe("string");
    expect(typeOfLast("string s; s[0:2];")).toBe("string");
    expect(typeOfLast("int a[]; len(a);")).toBe("int");
    expect(typeOfLast("dict d; len(d);")).toBe("int");
  });

  it("a literal with a variable is an error at that element", () => {
    expect(onlyError("float x = 1; float a[] = {1, x};")).toEqual({ message: "array literal must be constant; use array()", text: "x" });
    expect(onlyError("float x = 1; vector a[] = {{1, x, 2}};")).toEqual({
      message: "array literal must be constant; use array()",
      text: "{1, x, 2}",
    });
  });

  it("an element that does not convert", () => {
    expect(onlyError("int a[] = {1, 'x'};")).toEqual({ message: "cannot assign string to int", text: "'x'" });
  });

  it("arrays of arrays and of void", () => {
    expect(onlyError("int[] a[];")).toEqual({ message: "arrays of arrays are not supported", text: "a[]" });
    expect(onlyError("void a[];").message).toBe("a variable cannot be void");
  });

  it("empty braces need a context", () => {
    expect(onlyError("printf('%d', {});")).toEqual({
      message: "an empty {} needs a type from its context (an array or a dict)",
      text: "{}",
    });
  });

  it("array() needs arguments or a context; arguments need a common type", () => {
    expect(onlyError("printf('%d', array());").message).toBe(
      "array() with no arguments needs a type from its context, e.g. int a[] = array();",
    );
    expect(onlyError("printf('%d', array(1, 'a'));").message).toBe("the arguments of array() have no common type (int, string)");
    expect(onlyError("int a[]; printf('%d', array(a));").message).toBe("the arguments of array() have no common type (int[])");
  });

  it("no implicit conversion between array types", () => {
    expect(onlyError("int a[]; float b[] = a;")).toEqual({ message: "cannot assign int[] to float[]", text: "a" });
  });

  it("indexes are ints", () => {
    expect(onlyError("int a[]; a['x'];")).toEqual({ message: "an index must be an int, not string", text: "'x'" });
    expect(problemsOf("int a[]; a[1.5];").map((p) => p.message)).toEqual(["an index is a float; it is truncated to int"]);
  });

  it("slices of what cannot be sliced", () => {
    expect(onlyError("vector v; v[0:1];")).toEqual({ message: "cannot slice vector", text: "v[0:1]" });
    expect(onlyError("int a[]; a[0:'x'];")).toEqual({ message: "a slice end must be an int, not string", text: "'x'" });
  });

  // houdini-check: the docs do not mention comparing arrays; we leave it out.
  it("arrays are not compared, added or used as conditions", () => {
    expect(onlyError("int a[], b[]; a == b;").message).toBe("cannot apply '==' to int[] and int[]");
    expect(onlyError("int a[], b[]; a + b;").message).toBe("cannot apply '+' to int[] and int[]");
    expect(onlyError("int a[]; if (a) {}").message).toBe("a condition must be int, float or string, not int[]");
  });

  it("set() from a float array needs the context to choose", () => {
    expect(errorsOf("float a[]; printf('%g', set(a));")[0]).toMatch(/^ambiguous call set\(float\[\]\)/);
  });

  it("const arrays cannot be changed", () => {
    expect(onlyError("const int a[] = {1}; a[0] = 2;").message).toBe("cannot assign to const 'a'");
  });

  it("array attributes stay unsupported", () => {
    expect(errorsOf("i[]@pts;")).toEqual(["array attributes are not supported yet"]);
    expect(errorsOf("int @pts[];")).not.toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import type { SnippetProblem } from "./problems.js";
import { errorsOf, pointValue, printed, problemsOf } from "./snippet-test-helpers.js";

function shown(source: string): string {
  return printed(source)[0] ?? "";
}

describe("dicts", () => {
  it("declared empty or with {}", () => {
    expect(shown("dict d; printf('%d', len(d));")).toBe("0");
    expect(shown("dict d = {}; printf('%d', len(d));")).toBe("0");
  });

  it("only the empty literal", () => {
    expect(errorsOf("dict d = {1};")).toEqual(["a dict literal can only be empty: {}"]);
  });

  it("stores values of every allowed type and reads them back typed", () => {
    const source = [
      "dict d;",
      "d['i'] = 3; d['f'] = 2.5; d['v'] = {1, 2, 3}; d['s'] = 'x';",
      "d['m'] = matrix3(2); d['a'] = array(1, 2); d['fa'] = {1.5}; d['sa'] = {'p', 'q'};",
      "dict inner; inner['k'] = 1; d['dict'] = inner; dict list[] = array(inner); d['list'] = list;",
      "int i = d['i']; float f = d['f']; vector v = d['v']; string s = d['s']; matrix3 m = d['m'];",
      "int a[] = d['a']; float fa[] = d['fa']; string sa[] = d['sa']; dict back = d['dict']; dict l[] = d['list'];",
      "printf('%d %g %g %s %g %d %g %s %d %d %d', i, f, v, s, m, a, fa, sa, int(back['k']), len(l), len(d));",
    ].join("\n");
    expect(shown(source)).toBe("3 2.5 {1,2,3} x {2,0,0,0,2,0,0,0,2} {1,2} {1.5} {p,q} 1 1 10");
  });

  it("function-style casts give the read its type", () => {
    expect(shown("dict d; d['a'] = 7; printf('%d %g', int(d['a']) + 1, float(d['a']) / 2);")).toBe("8 3.5");
    expect(pointValue("dict d; d['p'] = {1, 2, 3}; @P = vector(d['p']);", "P")).toEqual([1, 2, 3]);
  });

  it("a missing key gives the zero of the type read", () => {
    expect(shown("dict d; int i = d['no']; vector v = d['no']; string s = d['no']; printf('%d %g [%s]', i, v, s);")).toBe(
      "0 {0,0,0} []",
    );
  });

  // houdini-check: "converted where possible" — numbers to vectors and matrices, vectors and matrices to other sizes,
  // int[] ↔ float[]; anything else gives the zero of the type read.
  it("a stored value of another type is converted where possible, else the zero", () => {
    const source = [
      "dict d; d['f'] = 2.7; d['v'] = {1, 2, 3}; d['s'] = '5'; d['a'] = array(1.5, 2.5);",
      "int i = d['f']; vector v = d['f']; vector4 v4 = d['v']; float f = d['s']; int a[] = d['a']; float g = d['v'];",
      "printf('%d %g %g %g %d %g', i, v, v4, f, a, g);",
    ].join("\n");
    expect(shown(source)).toBe("2 {2.7,2.7,2.7} {1,2,3,1} 0 {1,2} 0");
  });

  it("a write replaces the value and its type", () => {
    expect(shown("dict d; d['k'] = 1; d['k'] = 'now a string'; printf('[%s] %d', string(d['k']), len(d));")).toBe(
      "[now a string] 1",
    );
  });

  it("value semantics: assignment and storing copy", () => {
    expect(shown("dict a; a['k'] = 1; dict b = a; b['k'] = 2; b['n'] = 3; printf('%d %d', int(a['k']), len(a));")).toBe("1 1");
    expect(shown("int arr[] = {1}; dict d; d['a'] = arr; arr[0] = 9; int back[] = d['a']; printf('%d', back);")).toBe("{1}");
    expect(shown("dict d; d['a'] = array(1); int x[] = d['a']; x[0] = 9; int y[] = d['a']; printf('%d', y);")).toBe("{1}");
    expect(shown("dict inner; dict ds[] = array(inner); dict c = ds[0]; c['k'] = 1; printf('%d', len(ds[0]));")).toBe("0");
  });

  it("entries of dicts in arrays are written in place", () => {
    expect(shown("dict ds[]; ds[1]['k'] = 5; printf('%d %d %d', len(ds), len(ds[0]), int(ds[1]['k']));")).toBe("2 0 5");
  });

  it("a copied array of dicts does not share them", () => {
    expect(shown("dict ds[]; ds[0]['k'] = 1; dict es[] = ds; es[0]['k'] = 2; printf('%d', int(ds[0]['k']));")).toBe("1");
    expect(shown("dict ds[]; ds[0]['k'] = 1; dict es[] = ds[0:1]; es[0]['k'] = 2; printf('%d', int(ds[0]['k']));")).toBe("1");
  });

  it("printf shows a dict", () => {
    expect(shown("dict d; d['b'] = 1; d['a'] = {1, 2, 3}; printf('%g', d);")).toBe('{"a":{1,2,3},"b":1}');
  });
});

describe("dict typing errors", () => {
  function onlyError(source: string): { message: string; text: string } {
    const errors = problemsOf(source).filter((p) => p.severity === "error");
    expect(errors).toHaveLength(1);
    const error = errors[0] as SnippetProblem;
    return { message: error.message, text: source.slice(error.range.start.offset, error.range.end.offset) };
  }

  it("a read with no type from its context is ambiguous", () => {
    expect(onlyError("dict d; d['a'] = d['b'];")).toEqual({ message: 'ambiguous type: cast the read, e.g. int(d["key"])', text: "d['b']" });
    expect(onlyError("dict d; float x = d['a'] + 1;")).toEqual({
      message: 'ambiguous type: cast the read, e.g. int(d["key"])',
      text: "d['a']",
    });
    expect(onlyError("dict d; d['a'] += 1;")).toEqual({ message: 'ambiguous type: cast the read, e.g. int(d["key"])', text: "d['a']" });
    expect(onlyError("dict d; d['a']++;").message).toBe('ambiguous type: cast the read, e.g. int(d["key"])');
    expect(onlyError("dict d; d['a'].x = 1;").message).toBe('ambiguous type: cast the read, e.g. int(d["key"])');
  });

  it("keys are strings", () => {
    expect(onlyError("dict d; d[1] = 2;")).toEqual({ message: "dict keys are strings, not int", text: "1" });
    expect(onlyError("dict d; int x = d[0];")).toEqual({ message: "dict keys are strings, not int", text: "0" });
  });

  it("values of types a dict cannot hold", () => {
    expect(onlyError("dict d; vector v[]; d['a'] = v;")).toEqual({ message: "a dict cannot hold vector[]", text: "v" });
    expect(onlyError("dict d; vector a[] = d['k'];").message).toBe("a dict cannot hold vector[]");
  });

  it("dict attributes stay unsupported", () => {
    expect(errorsOf("d@d;")).toEqual(["dict attributes are not supported yet"]);
    expect(errorsOf("dict @d;")).toEqual(["cannot declare an attribute of type 'dict'"]);
  });
});

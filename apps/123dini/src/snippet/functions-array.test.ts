import { describe, expect, it } from "vitest";
import { compileSnippet } from "./compile.js";
import { evaluateExpression } from "./expression.js";
import { onePoint, errorsOf, pointValue, printed } from "./snippet.test-helpers.js";
import { runSnippet } from "./run.js";
import { MAX_ARRAY_LENGTH } from "./runtime-limits.js";

/** What `printf(conversion, <expression>)` prints after `setup`. */
function shown(setup: string, expression: string, conversion = "%g"): string {
  return printed(`${setup} printf("${conversion}", ${expression});`)[0] ?? "";
}

/** The problems of running `source` on one point (limits, run-time errors). */
function runProblems(source: string): string[] {
  const compiled = compileSnippet(source);
  if (!compiled.ok) throw new Error(compiled.problems.map((p) => p.message).join("; "));
  return runSnippet(compiled.program, { inputs: [onePoint()], runOver: "point" }).problems.map((p) => p.message);
}

describe("by-reference arguments of library functions", () => {
  it("are written back to a local and to a struct member", () => {
    expect(shown("int a[] = array(1, 2); push(a, 3);", "a")).toBe("{1,2,3}");
    expect(shown("struct S { int a[]; } S s = S(); push(s.a, 4); push(s.a, 5);", "s.a")).toBe("{4,5}");
  });

  it("reject an argument that is not a place", () => {
    expect(errorsOf("push(array(1, 2), 3);")[0]).toBe(
      "push() changes its argument 1: it must be a variable, attribute, element or member of type int[]",
    );
  });

  it("reject a place of another type", () => {
    expect(errorsOf("int x = 1; pop(x);")[0]).toMatch(/^no version of pop\(\)/);
  });

  it("reject a const variable", () => {
    expect(errorsOf("const int a[] = {1}; push(a, 2);")[0]).toBe("cannot assign to const 'a'");
  });

  it("evaluate the place once", () => {
    // `pop(arrays[i++].a)` steps `i` once and changes the element it read.
    const setup = "struct S { int a[]; } S s[] = array(S(), S()); push(s[0].a, 7); push(s[1].a, 8); int i = 0; int v = pop(s[i++].a);";
    expect(shown(setup, "i")).toBe("1");
    expect(shown(setup, "v")).toBe("7");
    expect(shown(setup, "len(s[0].a)")).toBe("0");
    expect(shown(setup, "len(s[1].a)")).toBe("1");
  });

  it("show the parameter as & in candidate lists", () => {
    expect(errorsOf('push(1, "x");')[0]).toContain("void push(int[] &, int)");
  });

  it("are not in parm expressions (no variables there)", () => {
    const result = evaluateExpression("push(1, 2)");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems[0]?.message).toBe("unknown function 'push'");
  });
});

describe("append and push", () => {
  it.each(["append", "push"])("%s adds a value or an array of values", (name) => {
    expect(shown(`float a[] = array(1.5); ${name}(a, 2); ${name}(a, array(3.0, 4.0));`, "a")).toBe("{1.5,2,3,4}");
    expect(shown(`vector a[]; ${name}(a, {1, 2, 3});`, "a")).toBe("{{1,2,3}}");
    expect(shown(`string a[]; ${name}(a, "x");`, "a", "%s")).toBe("{x}");
  });

  it("appending an array to itself appends its old elements", () => {
    expect(shown("int a[] = array(1, 2); append(a, a);", "a")).toBe("{1,2,1,2}");
  });

  it("stores a copy of a dict, not the caller's dict", () => {
    expect(shown('dict d; d["k"] = 1; dict a[]; push(a, d); d["k"] = 2; int k = a[0]["k"];', "k")).toBe("1");
  });

  it("leaves the pushed array unchanged", () => {
    expect(shown("int a[]; int b[] = array(1, 2); append(a, b); push(a, 3);", "b")).toBe("{1,2}");
  });

  it("the changed array reaches an attribute", () => {
    expect(pointValue("int a[] = array(1); push(a, 5); i@n = len(a);", "n")).toEqual(2);
  });

  it("stops the run past the array limit", () => {
    const source = `int a[]; resize(a, ${MAX_ARRAY_LENGTH}); push(a, 1);`;
    expect(runProblems(source)[0]).toMatch(/grow past/);
  });
});

describe("pop and removeindex", () => {
  it("pop removes and gives the last element", () => {
    expect(shown("int a[] = array(1, 2, 3); int v = pop(a);", "v")).toBe("3");
    expect(shown("int a[] = array(1, 2, 3); int v = pop(a);", "a")).toBe("{1,2}");
  });

  it("pop with an index removes that element", () => {
    expect(shown("int a[] = array(1, 2, 3); int v = pop(a, 0);", "a")).toBe("{2,3}");
  });

  // houdini-check: an empty array or an index out of range gives the zero and changes nothing.
  it("an empty array or an index out of range gives the zero", () => {
    expect(shown("vector a[]; vector v = pop(a);", "v")).toBe("{0,0,0}");
    expect(shown("int a[] = array(1); int v = removeindex(a, 5);", "v")).toBe("0");
    expect(shown("int a[] = array(1); int v = removeindex(a, 5);", "a")).toBe("{1}");
  });

  it("removeindex counts a negative index from the end", () => {
    expect(shown('string a[] = array("x", "y", "z"); string v = removeindex(a, -1);', "v", "%s")).toBe("z");
    expect(shown('string a[] = array("x", "y", "z"); removeindex(a, 1);', "a", "%s")).toBe("{x,z}");
  });
});

describe("insert", () => {
  it("inserts a value or values before an index", () => {
    expect(shown("int a[] = array(1, 2); insert(a, 1, 9);", "a")).toBe("{1,9,2}");
    expect(shown("int a[] = array(1, 2); insert(a, 0, array(7, 8));", "a")).toBe("{7,8,1,2}");
  });

  // houdini-check: past the end grows with zeros; a negative index counts from the end, then clamps to 0.
  it("past the end grows the array; negative indexes count from the end", () => {
    expect(shown("int a[] = array(1); insert(a, 3, 5);", "a")).toBe("{1,0,0,5}");
    expect(shown("int a[] = array(1, 2); insert(a, -1, 5);", "a")).toBe("{1,5,2}");
    expect(shown("int a[] = array(1, 2); insert(a, -10, 5);", "a")).toBe("{5,1,2}");
  });
});

describe("removevalue", () => {
  it("removes the first equal element and says whether there was one", () => {
    expect(shown("int a[] = array(1, 2, 1); int r = removevalue(a, 1);", "a")).toBe("{2,1}");
    expect(shown("int a[] = array(1, 2, 1); int r = removevalue(a, 1);", "r")).toBe("1");
    expect(shown("int a[] = array(1); int r = removevalue(a, 4);", "r")).toBe("0");
    expect(shown("vector a[] = array({1,2,3}, {4,5,6}); removevalue(a, {4,5,6});", "a")).toBe("{{1,2,3}}");
  });

  it("has no dict form (dicts have no ==)", () => {
    expect(errorsOf("dict a[]; dict d; removevalue(a, d);")[0]).toMatch(/^no version of removevalue\(\)/);
  });
});

describe("resize", () => {
  it("cuts or grows with zeros", () => {
    expect(shown("int a[] = array(1, 2, 3); resize(a, 1);", "a")).toBe("{1}");
    expect(shown("float a[] = array(1.5); resize(a, 3);", "a")).toBe("{1.5,0,0}");
  });

  it("grows with a given value", () => {
    expect(shown('string a[]; resize(a, 2, "q");', "a", "%s")).toBe("{q,q}");
  });

  it("each new dict is its own", () => {
    expect(shown('dict d; dict a[]; resize(a, 2, d); a[0]["k"] = 1;', "len(a[1])")).toBe("0");
  });

  // houdini-check: a negative size empties the array.
  it("a negative size empties the array", () => {
    expect(shown("int a[] = array(1, 2); resize(a, -1);", "a")).toBe("{}");
  });

  it("stops the run past the array limit", () => {
    expect(runProblems(`int a[]; resize(a, ${MAX_ARRAY_LENGTH + 1});`)[0]).toMatch(/grow past/);
  });
});

describe("reverse, sort, argsort, reorder", () => {
  it("reverse gives a new array", () => {
    expect(shown("int a[] = array(1, 2, 3); int b[] = reverse(a);", "b")).toBe("{3,2,1}");
    expect(shown("int a[] = array(1, 2, 3); int b[] = reverse(a);", "a")).toBe("{1,2,3}");
  });

  it("sort gives a new ascending array", () => {
    expect(shown("float a[] = array(3, 1.5, 2); float b[] = sort(a);", "b")).toBe("{1.5,2,3}");
    expect(shown("float a[] = array(3, 1.5, 2); float b[] = sort(a);", "a")).toBe("{3,1.5,2}");
    // houdini-check: strings sort by character code.
    expect(shown('string a[] = array("b", "B", "a"); string b[] = sort(a);', "b", "%s")).toBe("{B,a,b}");
  });

  it("argsort gives the sorting order, stable", () => {
    expect(shown("int a[] = array(30, 10, 20, 10); int b[] = argsort(a);", "b")).toBe("{1,3,2,0}");
  });

  it("sort has no vector form", () => {
    expect(errorsOf("vector a[]; vector b[] = sort(a);")[0]).toMatch(/^no version of sort\(\)/);
  });

  // houdini-check: an index out of range in reorder gives the zero; a negative one counts from the end.
  it("reorder picks elements by index", () => {
    expect(shown("int a[] = array(10, 20, 30); int b[] = reorder(a, array(2, 0, -1, 7));", "b")).toBe("{30,10,30,0}");
  });

  it("reorder copies dict elements", () => {
    expect(shown('dict d; d["k"] = 1; dict a[] = array(d); dict b[] = reorder(a, array(0)); b[0]["k"] = 2; int k = a[0]["k"];', "k")).toBe("1");
  });
});

describe("find and isvalidindex", () => {
  it("find gives the first index or -1", () => {
    expect(shown("int a[] = array(5, 6, 5);", "find(a, 5)")).toBe("0");
    expect(shown("int a[] = array(5, 6, 5);", "find(a, 7)")).toBe("-1");
    expect(shown("vector a[] = array({1,2,3}, {4,5,6});", "find(a, {4,5,6})")).toBe("1");
    expect(shown('string a[] = array("x", "y");', 'find(a, "y")')).toBe("1");
  });

  it("find searches from start to before end", () => {
    expect(shown("int a[] = array(5, 6, 5);", "find(a, 5, 1)")).toBe("2");
    expect(shown("int a[] = array(5, 6, 5);", "find(a, 5, 1, 2)")).toBe("-1");
  });

  it("a float array finds an int", () => {
    expect(shown("float a[] = array(1.5, 2);", "find(a, 2)")).toBe("1");
  });

  // houdini-check: isvalidindex is 0 for negative indexes.
  it("isvalidindex says whether 0 <= index < len", () => {
    expect(shown("int a[] = array(1, 2);", "isvalidindex(a, 1)")).toBe("1");
    expect(shown("int a[] = array(1, 2);", "isvalidindex(a, 2)")).toBe("0");
    expect(shown("int a[] = array(1, 2);", "isvalidindex(a, -1)")).toBe("0");
  });
});

describe("sum, avg, min, max", () => {
  it("of numbers", () => {
    expect(shown("int a[] = array(1, 2, 3);", "sum(a)")).toBe("6");
    expect(shown("float a[] = array(1, 2.5);", "sum(a)")).toBe("3.5");
    expect(shown("float a[] = array(1, 2);", "avg(a)")).toBe("1.5");
    expect(shown("int a[] = array(3, 1, 2);", "min(a)")).toBe("1");
    expect(shown("int a[] = array(3, 1, 2);", "max(a)")).toBe("3");
    expect(shown('string a[] = array("b", "c", "a");', "max(a)", "%s")).toBe("c");
  });

  // houdini-check: min and max of vectors are component by component.
  it("of vectors, component by component", () => {
    expect(shown("vector a[] = array({1, 5, 0}, {3, 2, 1});", "sum(a)")).toBe("{4,7,1}");
    expect(shown("vector a[] = array({1, 5, 0}, {3, 2, 1});", "avg(a)")).toBe("{2,3.5,0.5}");
    expect(shown("vector2 a[] = array(set(1, 5), set(3, 2));", "min(a)")).toBe("{1,2}");
    expect(shown("vector2 a[] = array(set(1, 5), set(3, 2));", "max(a)")).toBe("{3,5}");
  });

  // houdini-check: an empty array gives the zero.
  it("of an empty array give the zero", () => {
    expect(shown("float a[];", "avg(a)")).toBe("0");
    expect(shown("int a[];", "min(a)")).toBe("0");
    expect(shown("vector a[];", "sum(a)")).toBe("{0,0,0}");
  });

  it("int sums wrap at 32 bits", () => {
    expect(shown("int a[] = array(2147483647, 1);", "sum(a)", "%d")).toBe("-2147483648");
  });

  it("have no avg of an int array", () => {
    expect(errorsOf("int a[]; float f = avg(a);")[0]).toMatch(/^no version of avg\(\)/);
  });
});

describe("slice", () => {
  it("is the function form of a[start:end:step]", () => {
    const setup = "int a[] = array(0, 1, 2, 3, 4);";
    expect(shown(setup, "slice(a, 1, 3)")).toBe("{1,2}");
    expect(shown(setup, "slice(a, 0, 5, 2)")).toBe("{0,2,4}");
    expect(shown(setup, "slice(a, -2, 5)")).toBe("{3,4}");
    expect(shown(setup, "slice(a, 0, 0, 0, 0, -1)")).toBe("{4,3,2,1,0}");
    expect(shown(setup, "slice(a, 1, 2, 0, 0, 1)")).toBe("{2,3,4}");
  });
});

describe("in parm expressions", () => {
  it("the pure functions work", () => {
    expect(evaluateExpression("sum(array(1, 2, 3))")).toEqual({ ok: true, value: { type: "int", value: 6 }, problems: [] });
    expect(evaluateExpression("find(array(4, 5), 5)")).toEqual({ ok: true, value: { type: "int", value: 1 }, problems: [] });
  });
});

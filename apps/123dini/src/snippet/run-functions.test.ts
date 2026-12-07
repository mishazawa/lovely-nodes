import { describe, expect, it } from "vitest";
import { linePointsFixture } from "../geometry/index.js";
import type { SnippetProblem } from "./problems.js";
import { errorsOf, pointColumn, pointValue, printed, problemsOf, typeOfLast } from "./snippet-test-helpers.js";

function shown(source: string): string {
  return printed(source).join("|");
}

function onlyError(source: string): { message: string; text: string } {
  const errors = problemsOf(source).filter((p) => p.severity === "error");
  expect(errors.map((e) => e.message)).toHaveLength(1);
  const error = errors[0] as SnippetProblem;
  return { message: error.message, text: source.slice(error.range.start.offset, error.range.end.offset) };
}

describe("user functions", () => {
  it("defined and called, with and without the function keyword", () => {
    expect(shown("float twice(float x) { return x * 2; } printf('%g', twice(3));")).toBe("6");
    expect(shown("function float twice(float x) { return x * 2; } printf('%g', twice(1.5));")).toBe("3");
  });

  it("parameter groups, int to float arguments, several returns, void functions", () => {
    const source = [
      "float pick(int which; float a, b) { if (which) return a; return b; }",
      "void say(string s) { printf('%s;', s); }",
      "say('hi'); printf('%g %g', pick(1, 2, 3), pick(0, 2, 3));",
    ].join("\n");
    expect(shown(source)).toBe("hi;2 3");
  });

  it("array parameters and returns", () => {
    const source = "int[] firstTwo(int a[]) { return a[:2]; } int sum(int a[]) { int s = 0; foreach (int x; a) s += x; return s; }"
      + " int r[] = firstTwo(array(5, 6, 7)); printf('%d %d', r, sum(r));";
    expect(shown(source)).toBe("{5,6} 11");
  });

  it("a void function may end without return; return; leaves it early", () => {
    expect(shown("void f(int x) { if (x > 0) return; printf('neg'); } f(1); f(-1);")).toBe("neg");
  });

  it("return in a function does not end the element", () => {
    expect(pointValue("int f() { return 1; } i@a = f(); i@b = 2;", "b")).toBe(2);
  });

  it("not all paths returning a value is an error at the name", () => {
    expect(onlyError("float f(int x) { if (x) return 1; }")).toEqual({ message: "not all paths of 'f' return a value", text: "f" });
    expect(errorsOf("float f(int x) { if (x) return 1; else return 2; }")).toEqual([]);
    expect(errorsOf("float f(int x) { do { return 1; } while (0); }")).toEqual([]);
    expect(onlyError("float f() { while (1) { return 1; } }").message).toBe("not all paths of 'f' return a value");
  });

  it("return values are checked against the return type", () => {
    expect(onlyError("vector f() { return 'a'; }")).toEqual({ message: "cannot assign string to vector", text: "'a'" });
    expect(onlyError("void f() { return 1; }")).toEqual({ message: "void function 'f' cannot return a value", text: "1" });
    expect(onlyError("int f() { return; }").message).toBe("'f' must return a value (int)");
  });
});

describe("parameters by reference", () => {
  it("a write to a parameter reaches the caller's variable", () => {
    expect(shown("void inc(int x) { x++; } int a = 1; inc(a); inc(a); printf('%d', a);")).toBe("3");
  });

  it("component and element writes reach the caller", () => {
    expect(shown("void up(vector v) { v.y = 5; } vector p = 0; up(p); printf('%g', p);")).toBe("{0,5,0}");
    expect(shown("void put(int a[]) { a[3] = 1; } int a[] = {9}; put(a); printf('%d', a);")).toBe("{9,0,0,1}");
    expect(shown("void swap(int a[]) { int b[] = {7}; a = b; } int a[] = {1, 2}; swap(a); printf('%d', a);")).toBe("{7}");
  });

  it("bindings, array elements and components as arguments", () => {
    expect(pointValue("void up(float y) { y += 1; } up(@P.y); up(@P.y);", "P")).toEqual([0, 2, 0]);
    expect(pointValue("void put(vector v) { v = {1, 2, 3}; } put(@P);", "P")).toEqual([1, 2, 3]);
    expect(shown("void inc(int x) { x += 10; } int a[] = {1, 2}; inc(a[1]); inc(a[3]); printf('%d', a);")).toBe("{1,12,0,10}");
    expect(shown("void inc(float x) { x += 10; } vector v[] = {1}; inc(v[0].z); printf('%g', v);")).toBe("{{1,1,11}}");
    const g = linePointsFixture(3);
    expect(pointColumn("void twice(int n) { n *= 2; } i@n = @ptnum + 1; twice(i@n);", "n", g)).toEqual([2, 4, 6]);
  });

  it("expressions and literals are temporaries", () => {
    expect(shown("int inc(int x) { x++; return x; } int a = 1; printf('%d %d', inc(a + 1), a);")).toBe("3 1");
    expect(shown("int inc(int x) { x++; return x; } printf('%d', inc(4));")).toBe("5");
  });

  // houdini-check: an argument converted to the parameter's type (int → float) is a temporary: no write-back.
  it("a converted argument is not written back", () => {
    expect(shown("void set(float x) { x = 2.5; } int a = 1; set(a); printf('%d', a);")).toBe("1");
  });

  it("a written parameter given a temporary container does not change the source", () => {
    expect(shown("void clear(int a[]) { a[0] = 0; } int a[] = {5}; clear(a[0:1]); printf('%d', a);")).toBe("{5}");
  });

  it("writes through nested calls reach the outer caller", () => {
    expect(shown("void inc(int x) { x++; } void inc2(int y) { inc(y); inc(y); } int a = 0; inc2(a); printf('%d', a);")).toBe("2");
  });

  it("a read-only parameter is passed without a copy but cannot be changed", () => {
    expect(shown("int first(int a[]) { return a[0]; } int a[] = {4}; printf('%d', first(a));")).toBe("4");
    expect(onlyError("void f(const int x) { x = 1; }")).toEqual({ message: "cannot assign to const 'x'", text: "x" });
  });

  it("a returned parameter is a copy", () => {
    expect(shown("int[] same(int a[]) { return a; } int a[] = {1}; int b[] = same(a); b[0] = 9; printf('%d', a);")).toBe("{1}");
  });

  it("writing a const variable or a read-only binding through a parameter is an error", () => {
    expect(onlyError("void inc(int x) { x++; } const int a = 1; inc(a);")).toEqual({ message: "cannot assign to const 'a'", text: "a" });
    expect(onlyError("void inc(int x) { x++; } inc(@ptnum);").message).toBe("@ptnum is read-only");
    expect(errorsOf("int get(int x) { return x; } i@a = get(@ptnum);")).toEqual([]);
  });

  it("export parameters", () => {
    expect(shown("void out(export float r) { r = 4; } float r; out(r); printf('%g', r);")).toBe("4");
  });
});

describe("overloads", () => {
  it("by argument types", () => {
    const source = "string kind(int x) { return 'int'; } string kind(float x) { return 'float'; } string kind(string x) { return 'string'; }"
      + " printf('%s %s %s', kind(1), kind(1.5), kind('a'));";
    expect(shown(source)).toBe("int float string");
  });

  it("by expected return type", () => {
    const source = "int value() { return 1; } vector value() { return {1, 2, 3}; }"
      + " int i = value(); vector v = value(); printf('%d %g %g', i, v, float(value()));";
    expect(errorsOf(source)).toEqual(["ambiguous call value(); candidates: int value(); vector value()"]);
    expect(shown(source.replace(", float(value())", "").replace(" %g'", "'"))).toBe("1 {1,2,3}");
    expect(typeOfLast("int value() { return 1; } vector value() { return {1, 2, 3}; } vector(value());")).toBe("vector");
  });

  it("extends core functions", () => {
    expect(shown("int len(vector a[]; int extra) { return len(a) + extra; } vector a[] = {1}; printf('%d %d', len(a, 10), len(a));")).toBe(
      "11 1",
    );
  });

  // houdini-check: a user function with a core function's exact signature hides it.
  it("an identical signature hides the core one", () => {
    expect(shown("int len(string s) { return 42; } printf('%d', len('abc'));")).toBe("42");
  });

  it("the same signature twice in one scope is an error", () => {
    expect(onlyError("int f(int x) { return 1; } int f(int y) { return 2; }")).toEqual({
      message: "'f' is already defined with these parameters",
      text: "f",
    });
  });

  it("no matching overload lists the candidates", () => {
    expect(onlyError("int f(int x) { return x; } f('a');").message).toBe("no version of f() takes (string); candidates: int f(int)");
  });
});

describe("scopes and recursion", () => {
  it("a function is visible after its definition", () => {
    expect(onlyError("f(); void f() {}")).toEqual({ message: "unknown function 'f'", text: "f" });
  });

  it("nested functions are scoped like variables", () => {
    expect(shown("{ int g() { return 7; } printf('%d', g()); }")).toBe("7");
    expect(onlyError("{ int g() { return 7; } } g();").message).toBe("unknown function 'g'");
    expect(shown("int outer() { int inner(int x) { return x * 3; } return inner(2); } printf('%d', outer());")).toBe("6");
  });

  it("a function sees its own parameters and locals only", () => {
    expect(onlyError("int a = 1; int f() { return a; }")).toEqual({ message: "'a' is not declared", text: "a" });
    expect(shown("int a = 1; int f(int a) { return a * 10; } printf('%d', f(2));")).toBe("20");
  });

  it("a later function calls an earlier one", () => {
    expect(shown("int one() { return 1; } int two() { return one() + one(); } printf('%d', two());")).toBe("2");
  });

  it("recursion is an error, direct or through a nested function", () => {
    expect(onlyError("int f(int n) { return n > 0 ? f(n - 1) : 0; }")).toEqual({
      message: "recursion is not supported ('f' calls itself)",
      text: "f(n - 1)",
    });
    expect(onlyError("int f(int n) { int g(int m) { return f(m); } return g(n); }").message).toBe(
      "recursion is not supported ('f' calls itself)",
    );
  });

  it("an earlier overload of the same name is not recursion", () => {
    expect(shown("float f(float x) { return x + 0.5; } int f(int x) { return int(f(float(x))) + 10; } printf('%d', f(1));")).toBe("11");
  });

  // houdini-check: in Houdini, functions are compiled outside the snippet's body, where @ bindings do not exist.
  it("attribute bindings are not allowed inside functions", () => {
    expect(onlyError("void f() { @P.y = 1; }")).toEqual({
      message: "attributes (@name) cannot be used inside functions; pass them as arguments",
      text: "@P",
    });
    expect(onlyError("void f() { float @mass = 1; }").message).toBe("attributes (@name) cannot be used inside functions; pass them as arguments");
  });

  it("ch() works inside functions", () => {
    expect(errorsOf("float f() { return ch('scale'); }")).toEqual([]);
  });

  it("break and continue belong to the function's own loops", () => {
    expect(onlyError("while (1) { void f() { break; } break; }").message).toBe("'break' outside a loop");
  });

  it("loops in functions take from the loop budget", () => {
    expect(shown("int count(int n) { int c = 0; for (int i = 0; i < n; i++) c++; return c; } printf('%d', count(5));")).toBe("5");
  });
});

// Regression tests from an adversarial review of the language core: snippets a
// VEX user could write that once compiled to wrong JS or ran with wrong results.
import { describe, expect, it } from "vitest";
import { errorsOf, printed } from "./snippet.test-helpers.js";

function shown(source: string): string {
  return printed(source).join("|");
}

describe("generated names of user functions never collide", () => {
  it("a function named like another's written-parameter array", () => {
    const source = "void bump(int x) { x++; } int bump_out(int x) { return x * 10; } int y = 1; bump(y); printf('%d %d', y, bump_out(1));";
    expect(errorsOf(source)).toEqual([]);
    expect(shown(source)).toBe("2 10");
  });

  it("a function named like a struct's method", () => {
    const source = "struct h { int n; int get() { return n; } } int h__get(h s) { return 100; } h z = h(3); printf('%d %d', z->get(), h__get(z));";
    expect(shown(source)).toBe("3 100");
  });
});

describe("a by-reference argument place is evaluated once", () => {
  it("an index with a side effect runs once, and the write goes to the element passed", () => {
    const source = "void f(int x) { x = 5; } int a[] = {0, 0, 0}; int i = 0; f(a[i++]); printf('%d %d', a, i);";
    expect(shown(source)).toBe("{5,0,0} 1");
  });

  it("a component of an element", () => {
    const source = "void f(float x) { x += 1; } vector v[] = {0, 0}; int i = 0; f(v[i++].y); printf('%g %d', v, i);";
    expect(shown(source)).toBe("{{0,1,0},{0,0,0}} 1");
  });

  it("a method call on an element", () => {
    const source = "struct S { int n; void bump() { n++; } } S arr[]; arr[1].n = 0; int i = 0; arr[i++]->bump(); printf('%d %d %d', i, arr[0].n, arr[1].n);";
    expect(shown(source)).toBe("1 1 0");
  });

  it("several written arguments still swap", () => {
    const source = "void sw(int a; int b) { int t = a; a = b; b = t; } int v[] = {1, 2}; sw(v[0], v[1]); printf('%d', v);";
    expect(shown(source)).toBe("{2,1}");
  });
});

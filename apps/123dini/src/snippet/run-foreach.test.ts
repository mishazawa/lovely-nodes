import { describe, expect, it } from "vitest";
import { linePointsFixture } from "../geometry/index.js";
import { runSnippet } from "./run.js";
import { compileOk, errorsOf, printed } from "./snippet-test-helpers.js";

describe("foreach over arrays", () => {
  it.each([
    ["foreach (v; a) printf('%d ', v);", ["1 2 3 "]],
    ["foreach (int v; a) printf('%d ', v);", ["1 2 3 "]],
    ["foreach (i, v; a) printf('%d:%d ', i, v);", ["0:1 1:2 2:3 "]],
    ["foreach (int i; int v; a) printf('%d:%d ', i, v);", ["0:1 1:2 2:3 "]],
    ["foreach (int i, int v; a) printf('%d:%d ', i, v);", ["0:1 1:2 2:3 "]],
    ["foreach (float f; a) printf('%g ', f / 2);", ["0.5 1 1.5 "]],
  ])("%s", (loop, expected) => {
    expect(printed(`int a[] = {1, 2, 3}; ${loop}`)).toEqual(expected);
  });

  it("iterates arrays of vectors and strings", () => {
    expect(printed("vector a[] = {1, 2}; foreach (vector v; a) printf('%g ', v);")).toEqual(["{1,1,1} {2,2,2} "]);
    expect(printed("foreach (string s; {'x', 'y'}) printf('%s', s);")).toEqual(["xy"]);
  });

  it("break and continue", () => {
    expect(printed("foreach (int v; {1, 2, 3, 4}) { if (v == 2) continue; if (v == 4) break; printf('%d ', v); }")).toEqual(["1 3 "]);
  });

  it("the value is a copy: writing it does not change the array", () => {
    expect(printed("int a[] = {1, 2}; foreach (int v; a) v = 9; printf('%d', a);")).toEqual(["{1,2}"]);
    expect(printed("vector a[] = {1}; foreach (vector v; a) v.x = 9; printf('%g', a);")).toEqual(["{{1,1,1}}"]);
  });

  // houdini-check: the loop runs over the array as it was when the loop started.
  it("changing the array in the body does not change the iteration", () => {
    expect(printed("int a[] = {1, 2}; foreach (int v; a) { a[3] = 7; a[1] = 5; printf('%d ', v); } printf('%d', a);")).toEqual(["1 2 {1,5,0,7}"]);
  });

  // houdini-check: an untyped name already declared is assigned (and keeps the last value); a new one is declared for the loop.
  it("an untyped variable declared before is assigned, with conversion", () => {
    expect(printed("float v = -1; int i = -1; foreach (i, v; {3, 4}) {} printf('%g %d', v, i);")).toEqual(["4 1"]);
  });

  it("an untyped name not declared yet is declared for the loop with the element type", () => {
    expect(printed("foreach (v; {1.5, 2.5}) printf('%g ', v * 2);")).toEqual(["3 5 "]);
    expect(errorsOf("foreach (v; {1, 2}) {} printf('%d', v);")).toEqual(["'v' is not declared"]);
  });

  it("nested loops", () => {
    expect(printed("foreach (int a; {1, 2}) foreach (int b; {10, 20}) printf('%d ', a + b);")).toEqual(["11 21 12 22 "]);
  });

  it("reports what it cannot iterate and wrong variable types", () => {
    expect(errorsOf("foreach (v; 3) {}")).toEqual(["foreach needs an array or a string, not int"]);
    expect(errorsOf("foreach (vector v; {'a'}) {}")).toEqual(["cannot assign string to vector"]);
    expect(errorsOf("const int v = 1; foreach (v; {1}) {}")).toEqual(["cannot assign to const 'v'"]);
  });

  it("takes from the loop budget", () => {
    const source = "int a[] = {1, 2, 3, 4}; foreach (int v; a) i@n += v;";
    const g = linePointsFixture(3);
    expect(runSnippet(compileOk(source), { inputs: [g], runOver: "point", loopLimit: 12 }).problems).toEqual([]);
    const limited = runSnippet(compileOk(source), { inputs: [g], runOver: "point", loopLimit: 11 });
    expect(limited.problems.map((p) => p.message)).toEqual(["loop limit reached (11 iterations): is a loop endless?"]);
  });
});

describe("foreach over strings", () => {
  // ADR 0002: one iteration per UTF-8 byte; inside a character the value is "".
  it("gives the character at each byte offset, '' inside a character", () => {
    expect(printed("foreach (int i; string c; 'héllo') printf('%d[%s]', i, c);")).toEqual(["0[h]1[é]2[]3[l]4[l]5[o]"]);
  });

  it("ASCII strings give one character per iteration", () => {
    expect(printed("foreach (c; 'abc') printf('%s.', c);")).toEqual(["a.b.c."]);
  });
});

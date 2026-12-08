import { describe, expect, it } from "vitest";
import { findReferences, substituteReferences } from "./parm-reference.js";

describe("findReferences", () => {
  it("finds a reference after any character, spanning the whole form", () => {
    const text = "a(ch ../box1/sizey)";
    expect(findReferences(text)).toEqual([{ start: 1, end: text.length, path: "../box1/sizey" }]);
  });

  it("finds a reference that is the whole text, relative or absolute", () => {
    expect(findReferences("(ch tz)")).toEqual([{ start: 0, end: 7, path: "tz" }]);
    expect(findReferences("(ch /video/rotate1/angle)")).toEqual([
      { start: 0, end: 25, path: "/video/rotate1/angle" },
    ]);
  });

  it("allows whitespace before the closing parenthesis", () => {
    expect(findReferences("(ch tz  )")).toEqual([{ start: 0, end: 9, path: "tz" }]);
  });

  it("counts tabs and newlines as whitespace", () => {
    expect(findReferences("(ch\t../a/x\n)")).toEqual([{ start: 0, end: 12, path: "../a/x" }]);
    expect(findReferences("(ch\n\t x)")).toEqual([{ start: 0, end: 8, path: "x" }]);
    expect(findReferences("(ch\r\nx)")).toEqual([{ start: 0, end: 7, path: "x" }]);
  });

  it("finds several references in order", () => {
    const text = "(* 2 (ch ../box1/sizey)) + (ch tz)";
    expect(findReferences(text)).toEqual([
      { start: 5, end: 23, path: "../box1/sizey" },
      { start: 27, end: 34, path: "tz" },
    ]);
  });

  it("finds a reference inside an adapter's string literal", () => {
    const text = 'concat("(ch ../a/x)", "b")';
    expect(findReferences(text)).toEqual([{ start: 8, end: 19, path: "../a/x" }]);
  });

  it("reads text that does not fit the form as text, not as an error", () => {
    expect(findReferences("max(ch ../a, 2)")).toEqual([]);
    expect(findReferences("foo(ch)")).toEqual([]);
    expect(findReferences("(chair)")).toEqual([]);
    expect(findReferences("foo(ch + 1)")).toEqual([]);
    expect(findReferences("(ch ../a")).toEqual([]);
    expect(findReferences("(ch )")).toEqual([]);
    expect(findReferences("(chtz)")).toEqual([]);
    expect(findReferences("(ch a b)")).toEqual([]);
    expect(findReferences("(ch a-b)")).toEqual([]);
    expect(findReferences("(CH tz)")).toEqual([]);
    expect(findReferences("")).toEqual([]);
  });

  it("does not read an escaped form as a reference", () => {
    expect(findReferences("\\(ch ../a)")).toEqual([]);
    expect(findReferences("\\(ch ../a) (ch b)")).toEqual([{ start: 11, end: 17, path: "b" }]);
  });

  it("finds a reference right after a form that failed", () => {
    expect(findReferences("(ch (ch x))")).toEqual([{ start: 4, end: 10, path: "x" }]);
    expect(findReferences("(ch ../a(ch b)")).toEqual([{ start: 8, end: 14, path: "b" }]);
  });
});

describe("substituteReferences", () => {
  it("replaces each whole form with what the adapter returns", () => {
    expect(substituteReferences("a(ch ../x)", () => "(5)")).toBe("a(5)");
    const paths: string[] = [];
    const result = substituteReferences("(* 2 (ch ../box1/sizey)) + (ch tz)", (reference) => {
      paths.push(reference.path);
      return reference.path === "tz" ? "1" : "3";
    });
    expect(result).toBe("(* 2 3) + 1");
    expect(paths).toEqual(["../box1/sizey", "tz"]);
  });

  it("passes each reference's span to the adapter", () => {
    const spans: [number, number][] = [];
    substituteReferences("x (ch a) y", (reference) => {
      spans.push([reference.start, reference.end]);
      return "";
    });
    expect(spans).toEqual([[2, 8]]);
  });

  it("turns each escaped form into the plain form", () => {
    expect(substituteReferences("\\(ch ../a)", () => "0")).toBe("(ch ../a)");
    expect(substituteReferences("\\(ch a) (ch b) \\(chair", () => "7")).toBe("(ch a) 7 (chair");
  });

  it("leaves every other backslash to the adapter", () => {
    expect(substituteReferences('"a\\nb" \\\\ \\(c \\ch', () => "0")).toBe('"a\\nb" \\\\ \\(c \\ch');
    expect(substituteReferences("\\\\(ch a)", () => "0")).toBe("\\(ch a)");
  });

  it("returns text with no references unchanged", () => {
    expect(substituteReferences("max(ch ../a, 2)", () => "0")).toBe("max(ch ../a, 2)");
    expect(substituteReferences("", () => "0")).toBe("");
  });
});

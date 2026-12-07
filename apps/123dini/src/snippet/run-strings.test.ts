import { describe, expect, it } from "vitest";
import { errorsOf, printed } from "./snippet-test-helpers.js";

/** `printf("[%s]", expression)` after `setup`. */
function str(setup: string, expression: string): string {
  return printed(`${setup} printf("[%s]", ${expression});`)[0] ?? "";
}

// ADR 0002, SideFX `vex/strings`: indexes and lengths count UTF-8 bytes.
describe("string indexing by byte", () => {
  const s = "string s = 'héllo';"; // h é(2 bytes) l l o: 6 bytes

  it("len counts bytes", () => {
    expect(printed(`${s} printf('%d', len(s));`)).toEqual(["6"]);
    expect(printed("printf('%d', len('abc'));")).toEqual(["3"]);
  });

  it("an index at the start of a character gives the whole character", () => {
    expect(str(s, "s[0]")).toBe("[h]");
    expect(str(s, "s[1]")).toBe("[é]");
    expect(str(s, "s[3]")).toBe("[l]");
  });

  it("an index inside a character gives ''", () => {
    expect(str(s, "s[2]")).toBe("[]");
  });

  it("negative indexes count bytes from the end; out of range gives ''", () => {
    expect(str(s, "s[-1]")).toBe("[o]");
    expect(str(s, "s[-5]")).toBe("[é]");
    expect(str(s, "s[6]")).toBe("[]");
    expect(str(s, "s[-7]")).toBe("[]");
    expect(str("string a = 'abc';", "a[-1]")).toBe("[c]");
    expect(str("string a = 'abc';", "a[3]")).toBe("[]");
  });

  it("characters of 3 and 4 bytes", () => {
    expect(str("string e = '€x';", "e[0]")).toBe("[€]");
    expect(str("string e = '€x';", "e[3]")).toBe("[x]");
    expect(str("string e = '😀!';", "e[0]")).toBe("[😀]");
    expect(str("string e = '😀!';", "e[4]")).toBe("[!]");
    expect(printed("printf('%d', len('😀'));")).toEqual(["4"]);
  });
});

describe("string slices", () => {
  it.each([
    ["'hello'[1:3]", "[el]"],
    ["'hello'[-3:]", "[llo]"],
    ["'hello'[::-1]", "[olleh]"],
    ["'hello'[::2]", "[hlo]"],
    ["'héllo'[1:3]", "[é]"],
    ["'héllo'[3:]", "[llo]"],
  ])("%s", (expression, expected) => {
    expect(str("", expression)).toBe(expected);
  });

  // houdini-check: VEX keeps the raw bytes of a cut character; a JS string cannot, so each becomes U+FFFD.
  it("a slice through a character gives U+FFFD for each stray byte", () => {
    expect(str("", "'héllo'[0:2]")).toBe("[h�]");
    expect(str("", "'héllo'[2:4]")).toBe("[�l]");
  });
});

describe("strings are not changed through []", () => {
  it("is an error", () => {
    expect(errorsOf("string s = 'abc'; s[0] = 'x';")).toEqual([
      "strings cannot be changed through []; build a new string instead (with slices and +)",
    ]);
  });

  it("a new string from slices", () => {
    expect(str("string s = 'abc'; s = 'x' + s[1:];", "s")).toBe("[xbc]");
  });
});

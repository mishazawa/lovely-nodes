import { describe, expect, it } from "vitest";
import { escapeDrawtextText, escapeGraphLevel, escapeOptionLevel, escapeOptionValue } from "./filtergraph-escape.js";

describe("escapeOptionLevel", () => {
  it("leaves plain values and expressions alone", () => {
    expect(escapeOptionLevel("320x240")).toBe("320x240");
    expect(escapeOptionLevel("(iw-ow)/2")).toBe("(iw-ow)/2");
    expect(escapeOptionLevel("hello world")).toBe("hello world");
  });

  it("escapes colons, quotes and backslashes", () => {
    expect(escapeOptionLevel("a:b")).toBe("a\\:b");
    expect(escapeOptionLevel("it's")).toBe("it\\'s");
    expect(escapeOptionLevel("a\\b")).toBe("a\\\\b");
  });

  it("escapes whitespace at either end so it is not trimmed", () => {
    expect(escapeOptionLevel(" a b ")).toBe("\\ a b\\ ");
  });
});

describe("escapeGraphLevel", () => {
  it("escapes filtergraph separators and brackets", () => {
    expect(escapeGraphLevel("min(iw,320)")).toBe("min(iw\\,320)");
    expect(escapeGraphLevel("[a];b")).toBe("\\[a\\]\\;b");
  });

  it("does not escape colons, which belong to the option level", () => {
    expect(escapeGraphLevel("a:b")).toBe("a:b");
  });
});

describe("escapeOptionValue", () => {
  it("applies the option level, then the graph level", () => {
    expect(escapeOptionValue("it's")).toBe("it\\\\\\'s");
    expect(escapeOptionValue("a:b,c")).toBe("a\\\\:b\\,c");
  });

  it("leaves an empty value empty", () => {
    expect(escapeOptionValue("")).toBe("");
  });
});

describe("escapeDrawtextText", () => {
  it("escapes percent signs and backslashes for drawtext expansion", () => {
    expect(escapeDrawtextText("100% %{pts}")).toBe("100\\% \\%{pts}");
    expect(escapeDrawtextText("a\\b")).toBe("a\\\\b");
  });
});

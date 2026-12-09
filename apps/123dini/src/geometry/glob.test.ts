import { describe, expect, it } from "vitest";
import { globMatch } from "./glob.js";

describe("globMatch", () => {
  it("* matches any run, ? one character", () => {
    expect(globMatch("piece*", "piece12")).toBe(true);
    expect(globMatch("*12", "piece12")).toBe(true);
    expect(globMatch("p*e*2", "piece12")).toBe(true);
    expect(globMatch("*", "")).toBe(true);
    expect(globMatch("p?ece", "piece")).toBe(true);
    expect(globMatch("p?ece", "pece")).toBe(false);
    expect(globMatch("piece", "piece1")).toBe(false);
  });

  it("sets, ranges and negated sets", () => {
    expect(globMatch("[abc]x", "bx")).toBe(true);
    expect(globMatch("[a-c]x", "dx")).toBe(false);
    expect(globMatch("[!a-c]x", "dx")).toBe(true);
    expect(globMatch("[]]", "]")).toBe(true);
    expect(globMatch("a[", "a[")).toBe(true);
  });

  it("is case-sensitive", () => {
    expect(globMatch("Box*", "box1")).toBe(false);
  });
});

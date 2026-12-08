import { describe, expect, it } from "vitest";
import { FLAG_NAMES, isFlagName, normalizeFlags, withFlag } from "./flags.js";

describe("withFlag", () => {
  it("turns a flag on and off without touching the others or the input", () => {
    const flags = { display: true } as const;
    expect(withFlag(flags, "bypass", true)).toEqual({ display: true, bypass: true });
    expect(withFlag(flags, "display", false)).toEqual({});
    expect(flags).toEqual({ display: true });
  });
});

describe("normalizeFlags", () => {
  it("keeps only flags that are on, display first", () => {
    expect(Object.keys(normalizeFlags({ bypass: true, display: true }))).toEqual(["display", "bypass"]);
    expect(normalizeFlags({})).toEqual({});
  });

  it("orders every flag as FLAG_NAMES does: display, bypass, template, lock", () => {
    expect(Object.keys(normalizeFlags({ lock: true, template: true, bypass: true, display: true }))).toEqual([...FLAG_NAMES]);
    expect(FLAG_NAMES).toEqual(["display", "bypass", "template", "lock"]);
  });
});

describe("isFlagName", () => {
  it("knows the four flags and nothing else", () => {
    expect(FLAG_NAMES.every(isFlagName)).toBe(true);
    expect(isFlagName("hidden")).toBe(false);
  });
});

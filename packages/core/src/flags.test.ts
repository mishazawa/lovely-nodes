import { describe, expect, it } from "vitest";
import { normalizeFlags, withFlag } from "./flags.js";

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
});

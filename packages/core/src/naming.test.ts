import { describe, expect, it } from "vitest";
import { baseNameOfType, freeName } from "./naming.js";

describe("baseNameOfType", () => {
  it("takes the name part of a node type reference", () => {
    expect(baseNameOfType("ffmpeg::hflip::v1")).toBe("hflip");
  });
});

describe("freeName", () => {
  it("numbers an auto name from 1, taking the lowest free number", () => {
    expect(freeName("hflip", new Set(), true)).toBe("hflip1");
    expect(freeName("hflip", new Set(["hflip1", "hflip3"]), true)).toBe("hflip2");
  });

  it("keeps an explicit name that is free", () => {
    expect(freeName("flip", new Set(["hflip1"]), false)).toBe("flip");
  });

  it("suffixes a taken explicit name with the lowest free number", () => {
    expect(freeName("flip", new Set(["flip"]), false)).toBe("flip1");
    expect(freeName("flip", new Set(["flip", "flip1"]), false)).toBe("flip2");
  });
});

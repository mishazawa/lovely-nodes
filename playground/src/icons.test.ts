import { describe, expect, it } from "vitest";
import { ICON_OF_TYPE } from "./icons.js";
import { playgroundTypes } from "./types.js";

describe("playground icons (ADR 0032)", () => {
  it("names an icon only for types the playground offers, and the offered types carry it", () => {
    for (const [type, icon] of Object.entries(ICON_OF_TYPE)) {
      expect(playgroundTypes[type]?.icon).toBe(icon);
    }
  });
});

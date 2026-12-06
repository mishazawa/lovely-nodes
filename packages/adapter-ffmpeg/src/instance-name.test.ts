import { describe, expect, it } from "vitest";
import { instanceName } from "./instance-name.js";

describe("instanceName", () => {
  it("is the plain name for a root node", () => {
    expect(instanceName("/crop1")).toBe("crop1");
  });

  it("joins the levels of a nested path with dots", () => {
    expect(instanceName("/grade/flips/crop1")).toBe("grade.flips.crop1");
  });

  it("keeps paths that differ only in where `_` and `/` fall apart", () => {
    expect(instanceName("/a_b/c")).not.toBe(instanceName("/a/b_c"));
  });
});

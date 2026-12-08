import { describe, expect, it } from "vitest";
import { describePlanError } from "./describe-plan-error.js";

describe("describePlanError", () => {
  it("names the node a refusal is about", () => {
    expect(describePlanError({ type: "collapse-would-loop", path: "/grade/eq1" })).toBe(
      "Can't collapse: eq1 both reads from the selection and feeds it",
    );
    expect(describePlanError({ type: "not-a-subnet", path: "/hflip1" })).toBe("Can't extract hflip1: it is not a subnet");
    expect(describePlanError({ type: "empty-selection" })).toBe("Can't collapse: nothing is selected");
    expect(describePlanError({ type: "splits-block", path: "/net/block_begin1", end: "/net/block_end1" })).toBe(
      "Can't do that: block_begin1 and its block end block_end1 would be in different networks",
    );
  });
});

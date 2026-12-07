import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { quadFixture } from "./fixtures.js";
import type { Geometry } from "./geometry.js";

describe("checkGeometry", () => {
  it("accepts a sound geometry", () => {
    expect(checkGeometry(quadFixture())).toEqual([]);
  });

  it("reports broken topology", () => {
    const g = quadFixture();
    const broken: Geometry = { ...g, vertexPoint: new Int32Array([0, 1, 2, 9]), primStart: new Int32Array([0, 5, 4]) };
    const problems = checkGeometry(broken);
    expect(problems).toContain("vertex 3 refers to point 9 of 4");
    expect(problems).toContain("primStart has 3 entries for 1 primitives (expected count + 1)");
    expect(problems).toContain("primStart decreases at 2");
  });

  it("reports a missing P, wrong column lengths and bad groups", () => {
    const g = quadFixture();
    const broken: Geometry = {
      ...g,
      points: {
        count: 4,
        attributes: new Map([["Cd", createAttribute("vector", 3)]]),
        groups: new Map([["g", new Uint8Array([0, 2, 0, 0])]]),
      },
    };
    const problems = checkGeometry(broken);
    expect(problems).toContain("points have no P attribute");
    expect(problems.some((p) => p.startsWith("point attribute Cd: column holds 9 values"))).toBe(true);
    expect(problems).toContain("point group g: row 1 is 2, not 0 or 1");
  });

  it("reports string indices out of the table", () => {
    const g = quadFixture();
    const name = { type: "string", size: 1, indices: new Int32Array([0, 0, 0, 3]), strings: ["a"], default: "" } as const;
    const broken: Geometry = { ...g, points: { ...g.points, attributes: new Map(g.points.attributes).set("name", name) } };
    expect(checkGeometry(broken)).toEqual(["point attribute name: row 3 indexes string 3 of 1"]);
  });
});

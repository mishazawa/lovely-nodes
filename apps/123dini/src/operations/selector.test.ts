// A node's selector: the class its pattern names and the elements it picks now.
import { describe, expect, it } from "vitest";
import { quadFixture, withEdgeGroup, withGroup } from "../geometry/index.js";
import { blastDeclaration } from "./blast.js";
import { polyBevelDeclaration } from "./polybevel.js";
import { selectorClass, selectorElements } from "./selector.js";
import { xformDeclaration } from "./xform.js";

const xformSelector = xformDeclaration.selector!;

describe("selectorClass", () => {
  it("follows the Group Type", () => {
    expect(selectorClass(xformSelector, quadFixture(), { group: "", grouptype: "points" })).toBe("point");
    expect(selectorClass(xformSelector, quadFixture(), { group: "", grouptype: "edges" })).toBe("edge");
  });

  it("guesses for Guess, within the classes the node allows", () => {
    const quad = withEdgeGroup(withGroup(quadFixture(), "point", "top", Uint8Array.of(1, 1, 0, 0)), "rim", [0, 1]);
    expect(selectorClass(xformSelector, quad, { group: "top", grouptype: "guess" })).toBe("point");
    expect(selectorClass(xformSelector, quad, { group: "rim", grouptype: "guess" })).toBe("edge");
    expect(selectorClass(blastDeclaration.selector!, quad, { group: "rim", grouptype: "guess" })).toBe("primitive");
  });

  it("is the only class of a node without a Group Type", () => {
    expect(selectorClass(polyBevelDeclaration.selector!, quadFixture(), { group: "" })).toBe("edge");
  });
});

describe("selectorElements", () => {
  it("lists what the pattern picks, nothing for an empty pattern", () => {
    const quad = quadFixture();
    expect(selectorElements(quad, "point", "1-2")).toEqual([1, 2]);
    expect(selectorElements(quad, "primitive", "*")).toEqual([0]);
    expect(selectorElements(quad, "edge", "p0-1 p2-3")).toHaveLength(2);
    expect(selectorElements(quad, "point", " ")).toEqual([]);
  });
});

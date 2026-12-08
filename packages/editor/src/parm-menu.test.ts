import { describe, expect, it } from "vitest";
import { parmMenuRows, pickParmMenuItem } from "./parm-menu.js";

describe("pickParmMenuItem", () => {
  it("replaces the text with the token", () => {
    expect(pickParmMenuItem("replace", "top p0-3", "bottom")).toBe("bottom");
  });

  it("adds an absent token at the end, space-separated", () => {
    expect(pickParmMenuItem("toggle", "top p0-3", "bottom")).toBe("top p0-3 bottom");
  });

  it("gives the token alone when the text is empty or only spaces", () => {
    expect(pickParmMenuItem("toggle", "", "top")).toBe("top");
    expect(pickParmMenuItem("toggle", "   ", "top")).toBe("top");
  });

  it("removes a present token, every occurrence, keeping the others in order", () => {
    expect(pickParmMenuItem("toggle", "top bottom top ^5", "top")).toBe("bottom ^5");
  });

  it("compares whole tokens, never parts of one", () => {
    expect(pickParmMenuItem("toggle", "top2", "top")).toBe("top2 top");
  });

  it("splits on any whitespace and joins with one space", () => {
    expect(pickParmMenuItem("toggle", " a\tb\n c ", "b")).toBe("a c");
  });
});

describe("parmMenuRows", () => {
  it("labels each item with its label, else its token", () => {
    const rows = parmMenuRows("replace", "", [{ token: "top", label: "Top faces" }, { token: "p0-3" }]);
    expect(rows.map((row) => row.label)).toEqual(["Top faces", "p0-3"]);
  });

  it("checks the items whose token the text holds, in toggle mode", () => {
    const rows = parmMenuRows("toggle", "top ^5", [{ token: "top" }, { token: "bottom" }, { token: "^5" }]);
    expect(rows.map((row) => row.checked)).toEqual([true, false, true]);
  });

  it("checks the item equal to the whole text, in replace mode", () => {
    const rows = parmMenuRows("replace", "top", [{ token: "top" }, { token: "bottom" }]);
    expect(rows.map((row) => row.checked)).toEqual([true, false]);
  });

  it("checks nothing for an expression (null text)", () => {
    const rows = parmMenuRows("toggle", null, [{ token: "top" }]);
    expect(rows.map((row) => row.checked)).toEqual([false]);
  });
});

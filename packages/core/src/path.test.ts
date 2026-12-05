import { describe, expect, it } from "vitest";
import { ROOT, childPath, isValidName, movedPath, nameOf, parentOf } from "./path.js";

describe("paths", () => {
  it("joins a name under the root and under a node", () => {
    expect(childPath(ROOT, "hflip1")).toBe("/hflip1");
    expect(childPath("/video", "rotate1")).toBe("/video/rotate1");
  });

  it("splits a path into its parent network and its name", () => {
    expect(parentOf("/hflip1")).toBe("/");
    expect(parentOf("/video/rotate1")).toBe("/video");
    expect(nameOf("/video/rotate1")).toBe("rotate1");
  });
});

describe("isValidName", () => {
  it("accepts letters, digits and underscores not starting with a digit", () => {
    expect(isValidName("hflip1")).toBe(true);
    expect(isValidName("_tmp")).toBe(true);
  });

  it("rejects empty names, a leading digit and other characters", () => {
    expect(isValidName("")).toBe(false);
    expect(isValidName("1hflip")).toBe(false);
    expect(isValidName("h-flip")).toBe(false);
    expect(isValidName("a/b")).toBe(false);
  });
});

describe("movedPath", () => {
  it("moves the path itself and every path below it", () => {
    expect(movedPath("/video", "/video", "/clip")).toBe("/clip");
    expect(movedPath("/video/rotate1", "/video", "/clip")).toBe("/clip/rotate1");
    expect(movedPath("/video/a/b", "/video", "/clip")).toBe("/clip/a/b");
  });

  it("leaves other paths alone, including ones that only share a prefix", () => {
    expect(movedPath("/videos", "/video", "/clip")).toBe("/videos");
    expect(movedPath("/hflip1", "/video", "/clip")).toBe("/hflip1");
  });
});

import { describe, expect, it } from "vitest";
import { referencePathBetween, referenceTargetPath, resolveReferencePath } from "./resolve-reference-path.js";

describe("resolveReferencePath", () => {
  it("reads a bare name as the holder's own parm", () => {
    expect(resolveReferencePath("/video/rotate1", "tz")).toEqual({ node: "/video/rotate1", parm: "tz" });
  });

  it("resolves a relative path from the holder node", () => {
    expect(resolveReferencePath("/video/rotate1", "../box1/sizey")).toEqual({ node: "/video/box1", parm: "sizey" });
    expect(resolveReferencePath("/net", "inner/a")).toEqual({ node: "/net/inner", parm: "a" });
    expect(resolveReferencePath("/net/sub/n", "../../amount")).toEqual({ node: "/net", parm: "amount" });
    expect(resolveReferencePath("/a", "./x")).toEqual({ node: "/a", parm: "x" });
  });

  it("resolves an absolute path whatever the holder", () => {
    expect(resolveReferencePath("/video/rotate1", "/audio/gain1/volume")).toEqual({
      node: "/audio/gain1",
      parm: "volume",
    });
    expect(resolveReferencePath("/a/b", "/x")).toEqual({ node: "/", parm: "x" });
  });

  it("resolves a non-normalised path", () => {
    expect(resolveReferencePath("/net/n1", "../a/../b/x")).toEqual({ node: "/net/b", parm: "x" });
    expect(resolveReferencePath("/n1", "/a/../b/./x")).toEqual({ node: "/b", parm: "x" });
    expect(resolveReferencePath("/n1", "a//x")).toEqual({ node: "/n1/a", parm: "x" });
  });

  it("reaches the root but not above it", () => {
    expect(resolveReferencePath("/a", "../x")).toEqual({ node: "/", parm: "x" });
    expect(resolveReferencePath("/a", "../../x")).toBeNull();
    expect(resolveReferencePath("/a/b", "../../../x")).toBeNull();
    expect(resolveReferencePath("/a", "/../x")).toBeNull();
  });

  it("returns null when the path climbs above the root, even if it comes back", () => {
    expect(resolveReferencePath("/a", "../../a/x")).toBeNull();
  });

  it("takes the last segment as the parm name as written", () => {
    expect(resolveReferencePath("/a", "b/..")).toEqual({ node: "/a/b", parm: ".." });
  });
});

describe("referenceTargetPath", () => {
  it("writes a target as an absolute parm path", () => {
    expect(referenceTargetPath({ node: "/net/box1", parm: "sizey" })).toBe("/net/box1/sizey");
    expect(referenceTargetPath({ node: "/", parm: "q" })).toBe("/q");
  });
});

describe("referencePathBetween", () => {
  it("writes the holder's own parm as its bare name", () => {
    expect(referencePathBetween("/box1", { node: "/box1", parm: "sizey" })).toBe("sizey");
  });

  it("climbs to the common ancestor, then goes down", () => {
    expect(referencePathBetween("/transform1", { node: "/box1", parm: "sizey" })).toBe("../box1/sizey");
    expect(referencePathBetween("/a/b/c", { node: "/geo1", parm: "scale" })).toBe("../../../geo1/scale");
    expect(referencePathBetween("/net/sub/n", { node: "/net", parm: "amount" })).toBe("../../amount");
    expect(referencePathBetween("/net", { node: "/net/inner", parm: "a" })).toBe("inner/a");
  });

  it("reaches a parm of the root", () => {
    expect(referencePathBetween("/a", { node: "/", parm: "q" })).toBe("../q");
  });

  it("gives a path that resolves back to the target", () => {
    const holder = "/video/sub/rotate1";
    const target = { node: "/video/other/box1", parm: "sizey" };
    expect(resolveReferencePath(holder, referencePathBetween(holder, target))).toEqual(target);
  });
});

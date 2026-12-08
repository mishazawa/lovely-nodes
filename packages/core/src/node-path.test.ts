import { describe, expect, it } from "vitest";
import { nodePathBetween, resolveNodePath, rewriteNodePath } from "./node-path.js";

describe("resolveNodePath", () => {
  it("reads a relative path from the holder itself", () => {
    expect(resolveNodePath("/net/begin1", "../end1")).toBe("/net/end1");
    expect(resolveNodePath("/net/sub", "inner")).toBe("/net/sub/inner");
    expect(resolveNodePath("/net/begin1", ".")).toBe("/net/begin1");
    expect(resolveNodePath("/net/begin1", "./../end1")).toBe("/net/end1");
  });

  it("reads an absolute path from the root", () => {
    expect(resolveNodePath("/net/begin1", "/net/end1")).toBe("/net/end1");
    expect(resolveNodePath("/net/begin1", "/other//end1/")).toBe("/other/end1");
    expect(resolveNodePath("/net/begin1", "/")).toBe("/");
  });

  it("is null for a path climbing above the root and for the empty path", () => {
    expect(resolveNodePath("/begin1", "../../end1")).toBeNull();
    expect(resolveNodePath("/net/begin1", "")).toBeNull();
  });
});

describe("nodePathBetween", () => {
  it("writes the shortest relative path", () => {
    expect(nodePathBetween("/net/begin1", "/net/end1")).toBe("../end1");
    expect(nodePathBetween("/net/sub", "/net/sub/inner")).toBe("inner");
    expect(nodePathBetween("/a/b/c", "/a/x")).toBe("../../x");
    expect(nodePathBetween("/net/begin1", "/net/begin1")).toBe(".");
    expect(nodePathBetween("/net/begin1", "/net")).toBe("..");
  });

  it("round-trips through resolveNodePath", () => {
    for (const [holder, target] of [
      ["/a/b/c", "/a/x/y"],
      ["/a", "/b"],
      ["/a/b", "/a"],
      ["/a", "/a/b/c"],
    ] as const) {
      expect(resolveNodePath(holder, nodePathBetween(holder, target))).toBe(target);
    }
  });
});

describe("rewriteNodePath", () => {
  const moved = new Map([["/net/end1", "/net/loop_end"]]);

  it("keeps a path that still names the moved target", () => {
    expect(rewriteNodePath("../end1", { holderFrom: "/net/begin1", holderTo: "/net/begin1", moved: new Map() })).toBe("../end1");
    // The holder renamed in place: a sibling path still reaches.
    const renamedHolder = new Map([["/net/begin1", "/net/start"]]);
    expect(rewriteNodePath("../end1", { holderFrom: "/net/begin1", holderTo: "/net/start", moved: renamedHolder })).toBe("../end1");
    // Non-normalised text is kept byte for byte.
    expect(rewriteNodePath(".././end1", { holderFrom: "/net/begin1", holderTo: "/net/begin1", moved: new Map() })).toBe(".././end1");
  });

  it("rewrites a renamed target in the path's style", () => {
    const moves = { holderFrom: "/net/begin1", holderTo: "/net/begin1", moved };
    expect(rewriteNodePath("../end1", moves)).toBe("../loop_end");
    expect(rewriteNodePath("/net/end1", moves)).toBe("/net/loop_end");
    expect(rewriteNodePath(".././end1", moves)).toBe("../loop_end");
  });

  it("follows a target's ancestor moving", () => {
    const moves = { holderFrom: "/a", holderTo: "/a", moved: new Map([["/net", "/net2"]]) };
    expect(rewriteNodePath("../net/sub/end1", moves)).toBe("../net2/sub/end1");
    expect(rewriteNodePath("/net/sub/end1", moves)).toBe("/net2/sub/end1");
  });

  it("rewrites a relative path whose holder moved to another level", () => {
    const moves = { holderFrom: "/net/begin1", holderTo: "/net/sub/begin1", moved: new Map([["/net/begin1", "/net/sub/begin1"]]) };
    expect(rewriteNodePath("../end1", moves)).toBe("../../end1");
    expect(rewriteNodePath("/net/end1", moves)).toBe("/net/end1");
  });

  it("the deepest mapped ancestor wins", () => {
    const deep = new Map([
      ["/net", "/copy"],
      ["/net/end1", "/copy/end2"],
    ]);
    expect(rewriteNodePath("/net/end1", { holderFrom: "/x", holderTo: "/x", moved: deep })).toBe("/copy/end2");
  });

  it("leaves the empty path and one climbing above the root as written", () => {
    const moves = { holderFrom: "/begin1", holderTo: "/sub/begin1", moved: new Map([["/begin1", "/sub/begin1"]]) };
    expect(rewriteNodePath("", moves)).toBe("");
    expect(rewriteNodePath("../../end1", moves)).toBe("../../end1");
  });
});

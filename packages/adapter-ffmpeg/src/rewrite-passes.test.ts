import { describe, expect, it } from "vitest";
import { ffmpegRewritePasses } from "./rewrite-passes.js";

describe("ffmpegRewritePasses", () => {
  it("has no passes until transform fusion lands", () => {
    expect(ffmpegRewritePasses).toEqual([]);
  });
});

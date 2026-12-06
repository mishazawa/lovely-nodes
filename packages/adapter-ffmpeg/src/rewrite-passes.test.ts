import { describe, expect, it } from "vitest";
import { d4FusionPass } from "./d4-fusion.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";

describe("ffmpegRewritePasses", () => {
  it("runs D4 transform fusion", () => {
    expect(ffmpegRewritePasses).toEqual([d4FusionPass]);
  });
});

import { describe, expect, it } from "vitest";
import { frameSize } from "./redrawLoop.js";

describe("frameSize", () => {
  it("sizes the backing store in device pixels, rounded", () => {
    expect(frameSize(300.4, 200, 2)).toEqual({ cssWidth: 300.4, cssHeight: 200, ratio: 2, width: 601, height: 400 });
  });

  it("is never smaller than one pixel", () => {
    expect(frameSize(0, 0, 1)).toMatchObject({ width: 1, height: 1 });
  });
});

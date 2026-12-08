import { describe, expect, it } from "vitest";
import { backingSize, canvasTransform } from "./canvas-size.js";
import { initialView } from "./view.js";

describe("backingSize", () => {
  it("holds pixelRatio canvas pixels per CSS pixel, rounded", () => {
    expect(backingSize({ width: 800, height: 600 }, 2)).toEqual({ width: 1600, height: 1200 });
    expect(backingSize({ width: 101, height: 51 }, 1.5)).toEqual({ width: 152, height: 77 });
  });

  it("is at least one pixel and treats a missing ratio as 1", () => {
    expect(backingSize({ width: 0, height: 0 }, 2)).toEqual({ width: 1, height: 1 });
    expect(backingSize({ width: 300, height: 200 }, 0)).toEqual({ width: 300, height: 200 });
  });
});

describe("canvasTransform", () => {
  it("applies the view's translate and scale in canvas pixels", () => {
    const view = { ...initialView(), x: 10, y: -20, scale: 0.5 };
    expect(canvasTransform(view, 1)).toEqual([0.5, 0, 0, 0.5, 10, -20]);
    expect(canvasTransform(view, 2)).toEqual([1, 0, 0, 1, 20, -40]);
  });
});

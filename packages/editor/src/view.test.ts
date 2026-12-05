import { describe, expect, it } from "vitest";
import { MAX_FRAME_SCALE, MAX_SCALE, MIN_SCALE, frameView, initialView, panView, toNetwork, toScreen, zoomView } from "./view.js";

describe("view", () => {
  it("maps between screen and network space", () => {
    const view = { network: "/", x: 10, y: 20, scale: 2 };
    expect(toScreen(view, { x: 5, y: 5 })).toEqual({ x: 20, y: 30 });
    expect(toNetwork(view, { x: 20, y: 30 })).toEqual({ x: 5, y: 5 });
  });

  it("pans by a screen delta", () => {
    expect(panView(initialView(), 3, -4)).toEqual({ network: "/", x: 3, y: -4, scale: 1 });
  });

  it("zooms towards the cursor: the point under it stays put", () => {
    const view = { network: "/", x: 30, y: -10, scale: 1.2 };
    const cursor = { x: 200, y: 150 };
    const before = toNetwork(view, cursor);
    const zoomed = zoomView(view, cursor, 1.7);
    expect(zoomed.scale).toBeCloseTo(2.04);
    const after = toNetwork(zoomed, cursor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps the zoom", () => {
    expect(zoomView(initialView(), { x: 0, y: 0 }, 1000).scale).toBe(MAX_SCALE);
    expect(zoomView(initialView(), { x: 0, y: 0 }, 0.0001).scale).toBe(MIN_SCALE);
  });

  it("frames bounds centred in the viewport", () => {
    const framed = frameView(initialView(), { x: 100, y: 100, width: 400, height: 100 }, { width: 880, height: 600 });
    expect(framed.scale).toBe(MAX_FRAME_SCALE); // a fit of 2 is capped
    const centre = toScreen(framed, { x: 300, y: 150 });
    expect(centre.x).toBeCloseTo(440);
    expect(centre.y).toBeCloseTo(300);
  });

  it("frames a large network by shrinking it to fit", () => {
    const framed = frameView(initialView(), { x: 0, y: 0, width: 4000, height: 100 }, { width: 880, height: 600 });
    expect(framed.scale).toBeCloseTo(0.2);
  });

  it("frames nothing by returning to scale 1 with the origin centred", () => {
    expect(frameView(initialView(), null, { width: 800, height: 600 })).toEqual({ network: "/", x: 400, y: 300, scale: 1 });
  });
});

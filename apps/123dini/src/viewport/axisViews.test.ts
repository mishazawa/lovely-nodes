import { describe, expect, it } from "vitest";
import { backToFreeView, lookAlongAxis, NO_AXIS_MEMORY } from "./axisViews.js";
import { DEFAULT_CAMERA, type Camera } from "./camera.js";

const FREE: Camera = { ...DEFAULT_CAMERA, yaw: 0.7, pitch: 0.3 };

describe("axis views", () => {
  it("remembers the free view it leaves, and Space+1 goes back to it", () => {
    const top = lookAlongAxis(NO_AXIS_MEMORY, FREE, "+y", undefined, 1);
    expect(top.memory.beforeAxis).toBe(FREE);
    expect(top.memory.axisAngles).toEqual({ yaw: top.camera.yaw, pitch: top.camera.pitch });
    const back = backToFreeView(top.memory);
    expect(back?.camera).toBe(FREE);
    expect(back?.memory.axisAngles).toBeUndefined();
  });

  it("keeps the first free view through axis views in a row", () => {
    const top = lookAlongAxis(NO_AXIS_MEMORY, FREE, "+y", undefined, 1);
    const front = lookAlongAxis(top.memory, top.camera, "+z", undefined, 1);
    expect(front.memory.beforeAxis).toBe(FREE);
  });

  it("takes a view tumbled away from an axis view as the new free view", () => {
    const top = lookAlongAxis(NO_AXIS_MEMORY, FREE, "+y", undefined, 1);
    const tumbled: Camera = { ...top.camera, yaw: top.camera.yaw + 0.2 };
    expect(lookAlongAxis(top.memory, tumbled, "+z", undefined, 1).memory.beforeAxis).toBe(tumbled);
  });

  it("has nothing to go back to before any axis view", () => {
    expect(backToFreeView(NO_AXIS_MEMORY)).toBeUndefined();
  });
});

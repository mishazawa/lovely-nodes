import { describe, expect, it } from "vitest";
import { DEFAULT_CAMERA } from "./camera.js";
import { viewCamera } from "./viewCamera.js";

function harness() {
  let redraws = 0;
  const camera = viewCamera({ aspect: () => 1, bounds: () => ({ min: [-1, -1, -1], max: [1, 1, 1] }), redraw: () => redraws++ });
  return { camera, redraws: () => redraws };
}

describe("viewCamera", () => {
  it("starts at the default camera and redraws on every move", () => {
    const { camera, redraws } = harness();
    expect(camera.get()).toBe(DEFAULT_CAMERA);
    camera.toggleProjection();
    expect(camera.get().projection).toBe("orthographic");
    camera.home();
    expect(camera.get().projection).toBe("perspective");
    expect(redraws()).toBe(2);
  });

  it("goes back to the free view after axis views, and only then", () => {
    const { camera, redraws } = harness();
    camera.backToFreeView();
    expect(redraws()).toBe(0);
    const free = { ...DEFAULT_CAMERA, yaw: 0.4 };
    camera.set(free);
    camera.lookAlong("+y");
    camera.lookAlong("+z");
    camera.backToFreeView();
    expect(camera.get()).toBe(free);
  });
});

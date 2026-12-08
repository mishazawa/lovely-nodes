// The viewport in a real browser (Chromium, WebGL2): what only a browser can show.
// Camera math and buffers are tested headless beside their modules.
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cubeFixture, emptyGeometry } from "../geometry/index.js";
import { DEFAULT_CAMERA, frameBounds } from "./camera.js";
import { geometryBounds } from "./bounds.js";
import { meshBuffers } from "./meshBuffers.js";
import { mountViewport, type Viewport } from "./mountViewport.js";
import { createRenderer } from "./renderer.js";

function pixel(gl: WebGL2RenderingContext, x: number, y: number): number[] {
  const out = new Uint8Array(4);
  gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from(out);
}

describe("renderer", () => {
  it("draws the cube over the background in the centre of a framed view", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const gl = canvas.getContext("webgl2");
    expect(gl).not.toBeNull();
    if (gl === null) return;
    const renderer = createRenderer(gl);
    const camera = frameBounds(DEFAULT_CAMERA, geometryBounds(cubeFixture()));

    renderer.setMesh(meshBuffers(cubeFixture()));
    renderer.draw(camera, 64, 64);
    const withCube = pixel(gl, 32, 32);

    renderer.setMesh(meshBuffers(emptyGeometry()));
    renderer.draw(camera, 64, 64);
    const empty = pixel(gl, 32, 32);

    expect(gl.getError()).toBe(gl.NO_ERROR);
    expect(withCube).not.toEqual(empty);
    renderer.dispose();
  });
});

describe("mountViewport", () => {
  let viewport: Viewport | undefined;
  let host: HTMLElement | undefined;

  afterEach(() => {
    viewport?.dispose();
    host?.remove();
  });

  function mount(): Viewport {
    host = document.createElement("div");
    host.style.cssText = "width: 300px; height: 200px; display: flex";
    document.body.append(host);
    viewport = mountViewport(host);
    const canvas = host.querySelector("canvas");
    if (canvas !== null) canvas.style.cssText = "width: 100%; height: 100%";
    return viewport;
  }

  it("frames the first geometry it is shown", () => {
    const view = mount();
    view.show(cubeFixture());
    expect(view.camera().target).toEqual([0, 0, 0]);
    expect(view.camera().distance).toBeLessThan(DEFAULT_CAMERA.distance);
  });

  it("tumbles on a left drag and dollies on the wheel", async () => {
    const view = mount();
    view.show(cubeFixture());
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    const before = view.camera();

    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 100, y: 100 }, targetPosition: { x: 180, y: 100 } });
    expect(view.camera().yaw).not.toBe(before.yaw);

    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -200, bubbles: true, cancelable: true }));
    expect(view.camera().distance).toBeLessThan(before.distance);
  });
});

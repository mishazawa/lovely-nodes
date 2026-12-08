// The viewport in a real browser (Chromium, WebGL2): what only a browser can show.
// Camera math and buffers are tested headless beside their modules.
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cubeFixture, emptyGeometry, geometryFromArrays } from "../geometry/index.js";
import { axisView, DEFAULT_CAMERA, frameBounds } from "./camera.js";
import { gizmoLayout } from "./gizmo.js";
import { geometryBounds } from "./bounds.js";
import { meshBuffers } from "./meshBuffers.js";
import { mountViewport, type Viewport } from "./mountViewport.js";
import type { OptionStorage } from "./displayOptions.js";
import { createRenderer } from "./renderer.js";

/** A Storage stand-in, so tests do not share the browser's localStorage. */
function memoryStorage(): OptionStorage {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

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

  function mount(options: Parameters<typeof mountViewport>[1] = {}): Viewport {
    host = document.createElement("div");
    host.style.cssText = "width: 300px; height: 200px; display: flex; position: relative";
    document.body.append(host);
    viewport = mountViewport(host, { storage: memoryStorage(), ...options });
    const canvas = host.querySelector("canvas");
    if (canvas !== null) canvas.style.cssText = "width: 100%; height: 100%";
    const gizmo = host.querySelector<HTMLElement>(".viewport-gizmo");
    if (gizmo !== null) gizmo.style.cssText = "position: absolute; right: 0; top: 0; width: 84px; height: 84px";
    return viewport;
  }

  it("frames the first geometry it is shown", () => {
    const view = mount();
    view.show(cubeFixture());
    expect(view.camera().target).toEqual([0, 0, 0]);
    expect(view.camera().distance).toBeLessThan(DEFAULT_CAMERA.distance);
  });

  it("switches to the UV view with U: its own camera that does not tumble, picks mapped to the geometry, no uv said", async () => {
    const view = mount();
    const square = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
      polygons: [[0, 1, 2, 3]],
      vertexAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] } },
    });
    view.show(square);
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    const camera3d = view.camera();
    canvas.focus();
    await userEvent.keyboard("u");
    expect(view.displayOptions().uvView).toBe(true);
    expect(host?.classList.contains("uv-view")).toBe(true);
    const uvCamera = view.camera();
    expect([uvCamera.yaw, uvCamera.pitch, uvCamera.projection]).toEqual([0, 0, "orthographic"]);

    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 100, y: 100 }, targetPosition: { x: 180, y: 100 } });
    expect(view.camera().yaw).toBe(0);

    view.setSelectMode(true);
    await userEvent.keyboard("2");
    await userEvent.click(canvas, { position: { x: 150, y: 100 } });
    expect(view.selection().type).toBe("point");
    for (const point of view.selection().elements) expect(point).toBeLessThan(4);

    view.show(cubeFixture());
    expect(host?.querySelector(".viewport-hud")?.textContent).toContain("no uv");
    view.setDisplayOptions({ ...view.displayOptions(), uvView: false });
    expect(view.camera()).toEqual(camera3d);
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

  it("picks the primitive under a click in select mode and sends it with Delete", async () => {
    const sent: unknown[] = [];
    const view = mount({ onSelectionCommand: (command, selection) => sent.push([command, selection]) });
    view.show(cubeFixture());
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    view.setSelectMode(true);
    const before = view.camera();

    await userEvent.click(canvas, { position: { x: 150, y: 100 } });
    expect(view.camera()).toEqual(before);
    expect(view.selection().type).toBe("primitive");
    expect(view.selection().elements).toHaveLength(1);

    canvas.focus();
    await userEvent.keyboard("{Delete}");
    expect(sent).toEqual([["delete", view.selection()]]);
  });

  it("picks points in a dragged box after 2, and Esc goes back to tumbling", async () => {
    const view = mount();
    view.show(cubeFixture());
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    canvas.focus();
    await userEvent.keyboard("2");
    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 1, y: 1 }, targetPosition: { x: 299, y: 199 } });
    expect(view.selection()).toEqual({ type: "point", elements: [0, 1, 2, 3, 4, 5, 6, 7] });

    await userEvent.keyboard("{Escape}");
    const before = view.camera();
    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 100, y: 100 }, targetPosition: { x: 180, y: 100 } });
    expect(view.camera().yaw).not.toBe(before.yaw);
  });

  it("draws point numbers when asked, leaving out those the mesh hides", async () => {
    const view = mount({ storage: memoryStorage() });
    view.show(cubeFixture());
    const button = host?.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="pointNumbers"]');
    if (button == null) throw new Error("no toolbar button");
    button.click();
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const drawn = () => host?.querySelector<HTMLCanvasElement>(".viewport-labels")?.dataset.labels;
    await frames();
    // The default three-quarter view hides the cube's far corner.
    expect(drawn()).toBe("7");
    view.setDisplayOptions({ ...view.displayOptions(), shading: "wireframe" });
    await frames();
    expect(drawn()).toBe("8");
  });

  it("cycles shading with W and from the toolbar: wireframe, shaded, shaded + wire", async () => {
    const view = mount({ storage: memoryStorage() });
    view.show(cubeFixture());
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    canvas.focus();
    expect(view.displayOptions().shading).toBe("shadedWire");
    await userEvent.keyboard("w");
    expect(view.displayOptions().shading).toBe("wireframe");
    await userEvent.keyboard("w");
    expect(view.displayOptions().shading).toBe("shaded");
    const button = host?.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="shading"]');
    expect(button?.dataset.state).toBe("shaded");
    button?.click();
    expect(view.displayOptions().shading).toBe("shadedWire");
    expect(button?.dataset["tip"]).toBe("Shading (W): shaded + wire");
  });

  it("frames the selection with F, everything without one, and goes home with H", async () => {
    const view = mount({ storage: memoryStorage() });
    view.show(cubeFixture());
    const canvas = host?.querySelector("canvas");
    if (canvas == null) throw new Error("no canvas");
    canvas.focus();
    const framed = view.camera();
    const all = framed.distance;
    view.select({ type: "point", elements: [0] });
    await userEvent.keyboard("f");
    expect(view.camera().distance).toBeLessThan(all);
    expect(view.camera().target).not.toEqual([0, 0, 0]);

    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 100, y: 100 }, targetPosition: { x: 180, y: 140 } });
    await userEvent.keyboard("h");
    // Home is the first framing: the default angle, everything in view.
    expect(view.camera()).toEqual(framed);
    expect(framed.yaw).toBe(DEFAULT_CAMERA.yaw);

    view.select({ type: "point", elements: [] });
    host?.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="frame"]')?.click();
    expect(view.camera().target).toEqual([0, 0, 0]);
  });

  it("turns to the top view from the gizmo's top circle, and Space+3/Space+1 go to the front and back", async () => {
    const view = mount({ storage: memoryStorage() });
    view.show(cubeFixture());
    const gizmo = host?.querySelector<HTMLCanvasElement>(".viewport-gizmo");
    const canvas = host?.querySelector<HTMLCanvasElement>("canvas");
    if (gizmo == null || canvas == null) throw new Error("no gizmo");
    const free = view.camera();
    const top = gizmoLayout(free, 84).find((end) => end.axis === "+y");
    if (top === undefined) throw new Error("no +y");
    await userEvent.click(gizmo, { position: { x: top.x, y: top.y } });
    const bounds = geometryBounds(cubeFixture());
    const aspect = canvas.clientWidth / canvas.clientHeight;
    expect(view.camera()).toEqual(axisView(free, "+y", bounds, aspect));

    canvas.focus();
    await userEvent.keyboard("{ >}3{/ }");
    expect(view.camera()).toEqual(axisView(free, "+z", bounds, aspect));
    await userEvent.keyboard("{ >}1{/ }");
    expect(view.camera()).toEqual(free);
    // Without Space, 3 still picks edges.
    await userEvent.keyboard("s3");
    expect(view.camera()).toEqual(free);
  });

  it("switches projection with the toolbar button and O; an axis view is orthographic and tumbling keeps it", async () => {
    const view = mount({ storage: memoryStorage() });
    view.show(cubeFixture());
    const canvas = host?.querySelector<HTMLCanvasElement>("canvas");
    const button = host?.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="projection"]');
    if (canvas == null || button == null) throw new Error("no canvas or button");
    expect(view.camera().projection).toBe("perspective");
    button.click();
    expect(view.camera().projection).toBe("orthographic");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(button.dataset.state).toBe("orthographic");
    canvas.focus();
    await userEvent.keyboard("o");
    expect(view.camera().projection).toBe("perspective");

    await userEvent.keyboard("{ >}4{/ }");
    expect(view.camera().projection).toBe("orthographic");
    await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: 100, y: 100 }, targetPosition: { x: 160, y: 120 } });
    expect(view.camera().projection).toBe("orthographic");
    await userEvent.keyboard("{ >}1{/ }");
    expect(view.camera().projection).toBe("perspective");
  });

  it("keeps a toolbar option across a remount", () => {
    const storage = memoryStorage();
    mount({ storage });
    host?.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="primitiveNumbers"]')?.click();
    expect(viewport?.displayOptions().primitiveNumbers).toBe(true);
    viewport?.dispose();
    host?.remove();
    const again = mount({ storage });
    expect(again.displayOptions().primitiveNumbers).toBe(true);
    expect(host?.querySelector('.viewport-toolbar button[data-item="primitiveNumbers"]')?.classList.contains("active")).toBe(true);
  });
});

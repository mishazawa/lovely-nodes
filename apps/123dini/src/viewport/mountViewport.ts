// The DOM edge of the viewport: a canvas in a container, pointer and wheel input that
// moves the camera, a redraw on the next animation frame whenever something changed.
// It draws the geometry it is given and knows nothing about the graph.
import { emptyGeometry, type Geometry } from "../geometry/index.js";
import { geometryBounds } from "./bounds.js";
import { DEFAULT_CAMERA, dolly, frameBounds, type Camera } from "./camera.js";
import { meshBuffers } from "./meshBuffers.js";
import { applyGesture, gestureFor, type CameraGesture } from "./pointerGesture.js";
import { createRenderer } from "./renderer.js";

const EMPTY = emptyGeometry();

export type Viewport = {
  /** Draw this geometry from now on (undefined: nothing). The first geometry with points is framed. */
  show(geometry: Geometry | undefined): void;
  /** Move the camera so the current geometry fills the view (the F key over the viewport). */
  frame(): void;
  /** The camera now, for tests and for saving a view later. */
  camera(): Camera;
  dispose(): void;
};

export function mountViewport(container: HTMLElement): Viewport {
  const canvas = document.createElement("canvas");
  canvas.className = "viewport-canvas";
  canvas.tabIndex = 0;
  container.append(canvas);

  const gl = canvas.getContext("webgl2", { antialias: true });
  if (gl === null) {
    canvas.remove();
    const message = document.createElement("div");
    message.className = "viewport-message";
    message.textContent = "WebGL2 is not available in this browser.";
    container.append(message);
    return { show() {}, frame() {}, camera: () => DEFAULT_CAMERA, dispose: () => message.remove() };
  }

  const renderer = createRenderer(gl);
  let camera: Camera = DEFAULT_CAMERA;
  let geometry: Geometry | undefined;
  let framedOnce = false;
  let pending = 0;

  function redraw(): void {
    if (pending !== 0) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      renderer.draw(camera, width, height);
    });
  }

  function aspect(): number {
    return canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : 1;
  }

  function frame(): void {
    camera = frameBounds(camera, geometry === undefined ? undefined : geometryBounds(geometry), aspect());
    redraw();
  }

  let drag: { gesture: CameraGesture; x: number; y: number; pointer: number } | undefined;

  function onPointerDown(event: PointerEvent): void {
    const gesture = gestureFor(event);
    if (gesture === undefined) return;
    event.preventDefault();
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    drag = { gesture, x: event.clientX, y: event.clientY, pointer: event.pointerId };
  }

  function onPointerMove(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = { ...drag, x: event.clientX, y: event.clientY };
    camera = applyGesture(camera, drag.gesture, dx, dy, canvas.clientHeight);
    redraw();
  }

  function onPointerUp(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    drag = undefined;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    // Lines and pages are rare; treat them as a fixed number of pixels.
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    camera = dolly(camera, event.deltaY * scale);
    redraw();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      frame();
    }
  }

  const onContextMenu = (event: Event): void => event.preventDefault();
  const resize = new ResizeObserver(redraw);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("contextmenu", onContextMenu);
  resize.observe(canvas);
  redraw();

  return {
    show(next) {
      geometry = next;
      renderer.setMesh(meshBuffers(next ?? EMPTY));
      if (!framedOnce && next !== undefined && next.points.count > 0) {
        framedOnce = true;
        camera = frameBounds(camera, geometryBounds(next), aspect());
      }
      redraw();
    },
    frame,
    camera: () => camera,
    dispose() {
      resize.disconnect();
      if (pending !== 0) cancelAnimationFrame(pending);
      renderer.dispose();
      canvas.remove();
    },
  };
}

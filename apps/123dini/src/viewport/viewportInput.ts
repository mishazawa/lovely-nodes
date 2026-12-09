// Pointer, wheel and key input over the viewport canvas. A drag moves the camera or, in
// select mode, draws the pick box; the decisions are pure (pointerGesture.ts,
// viewportKeys.ts, selectionPicks.ts) and what they ask for is the host's to do.
import type { Camera } from "./camera.js";
import { dolly } from "./camera.js";
import { pickModeFor, type PickMode } from "./picking.js";
import { applyGesture, dragBox, gestureFor, selectModeGestureFor, wheelPixels, type PressGesture } from "./pointerGesture.js";
import type { PickDrag } from "./selectionPicks.js";
import { keyAction, type KeyAction, type KeyState } from "./viewportKeys.js";

export type InputHost = {
  readonly selectMode: () => boolean;
  readonly camera: () => Camera;
  readonly setCamera: (camera: Camera) => void;
  /** A select press let go: pick what the click or box covers. */
  readonly pick: (drag: PickDrag, mode: PickMode) => void;
  /** The state keys are read against, but for Space, which the input keeps. */
  readonly keyState: () => Omit<KeyState, "spaceHeld">;
  /** A key the viewport acts on. */
  readonly act: (action: KeyAction) => void;
};

export type ViewportInput = { dispose(): void };

export function mountViewportInput(canvas: HTMLCanvasElement, container: HTMLElement, host: InputHost): ViewportInput {
  const box = document.createElement("div");
  box.className = "viewport-box";
  box.hidden = true;
  container.append(box);

  let drag: { gesture: PressGesture; x: number; y: number; startX: number; startY: number; pointer: number; down: PointerEvent } | undefined;
  let spaceHeld = false;

  /** The pointer's position in the canvas, CSS pixels. */
  function local(clientX: number, clientY: number): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [clientX - rect.left, clientY - rect.top];
  }

  function onPointerDown(event: PointerEvent): void {
    const gesture = host.selectMode() ? selectModeGestureFor(event) : gestureFor(event);
    if (gesture === undefined) return;
    event.preventDefault();
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    drag = { gesture, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, pointer: event.pointerId, down: event };
  }

  function onPointerMove(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    if (drag.gesture === "select") {
      const [x0, y0] = local(drag.startX, drag.startY);
      const [x1, y1] = local(event.clientX, event.clientY);
      const shape = dragBox(x0, y0, x1, y1);
      box.hidden = shape.hidden;
      Object.assign(box.style, { left: `${shape.left}px`, top: `${shape.top}px`, width: `${shape.width}px`, height: `${shape.height}px` });
      return;
    }
    const gesture = drag.gesture;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = { ...drag, x: event.clientX, y: event.clientY };
    host.setCamera(applyGesture(host.camera(), gesture, dx, dy, canvas.clientHeight));
  }

  function onPointerUp(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    const done = drag;
    drag = undefined;
    box.hidden = true;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (done.gesture !== "select" || event.type !== "pointerup") return;
    const [x0, y0] = local(done.down.clientX, done.down.clientY);
    const [x1, y1] = local(event.clientX, event.clientY);
    host.pick({ x0, y0, x1, y1, width: canvas.clientWidth, height: canvas.clientHeight }, pickModeFor(done.down));
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    host.setCamera(dolly(host.camera(), wheelPixels(event.deltaY, event.deltaMode)));
  }

  function onKeyDown(event: KeyboardEvent): void {
    const action = keyAction(event, { ...host.keyState(), spaceHeld });
    if (action === undefined) return;
    event.preventDefault();
    if (action.type === "holdSpace") spaceHeld = true;
    else host.act(action);
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === " ") spaceHeld = false;
  }

  const onBlur = (): void => {
    spaceHeld = false;
  };
  const onContextMenu = (event: Event): void => event.preventDefault();

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("blur", onBlur);
  canvas.addEventListener("contextmenu", onContextMenu);

  return { dispose: () => box.remove() };
}

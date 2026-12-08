// The axis gizmo's DOM edge: a small 2D canvas in the viewport's top right corner, drawn
// from `gizmoLayout`; a click on an axis end looks along it (`gizmoHit`), a drag tumbles.
import type { Camera, ViewAxis } from "./camera.js";
import { tumble } from "./camera.js";
import { GIZMO_RADIUS, gizmoHit, gizmoLayout, type GizmoEnd } from "./gizmo.js";
import { isClick } from "./pointerGesture.js";

/** The gizmo's side, CSS pixels. */
const GIZMO_SIZE = 84;
const AXIS_COLORS = { x: "#ef7a72", y: "#8fd07f", z: "#6fa8ee" } as const;

export type GizmoHost = {
  readonly camera: () => Camera;
  /** A drag moved the camera. */
  readonly setCamera: (camera: Camera) => void;
  /** A click on an axis end. */
  readonly lookAlong: (axis: ViewAxis) => void;
  /** Where focus goes on a press, so viewport keys go on working. */
  readonly focus: () => void;
};

export type GizmoOverlay = {
  draw(ratio: number): void;
  dispose(): void;
};

export function mountGizmo(container: HTMLElement, host: GizmoHost): GizmoOverlay {
  const gizmo = document.createElement("canvas");
  gizmo.className = "viewport-gizmo";
  gizmo.title = "Click an axis to look along it; drag to tumble. Space+2 top, Space+3 front, Space+4 right, Space+1 back";
  container.append(gizmo);

  let drag: { x: number; y: number; startX: number; startY: number; pointer: number } | undefined;

  function onDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    host.focus();
    gizmo.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, pointer: event.pointerId };
  }

  function onMove(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    if (isClick(drag.startX, drag.startY, event.clientX, event.clientY)) return;
    host.setCamera(tumble(host.camera(), event.clientX - drag.x, event.clientY - drag.y));
    drag = { ...drag, x: event.clientX, y: event.clientY };
  }

  function onUp(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    const done = drag;
    drag = undefined;
    if (gizmo.hasPointerCapture(event.pointerId)) gizmo.releasePointerCapture(event.pointerId);
    if (!isClick(done.startX, done.startY, event.clientX, event.clientY)) return;
    const rect = gizmo.getBoundingClientRect();
    const scale = rect.width > 0 ? GIZMO_SIZE / rect.width : 1;
    const axis = gizmoHit(gizmoLayout(host.camera(), GIZMO_SIZE), (event.clientX - rect.left) * scale, (event.clientY - rect.top) * scale, GIZMO_SIZE);
    if (axis !== undefined) host.lookAlong(axis);
  }

  gizmo.addEventListener("pointerdown", onDown);
  gizmo.addEventListener("pointermove", onMove);
  gizmo.addEventListener("pointerup", onUp);
  gizmo.addEventListener("pointercancel", onUp);

  return {
    draw(ratio) {
      const size = Math.round(GIZMO_SIZE * ratio);
      if (gizmo.width !== size || gizmo.height !== size) {
        gizmo.width = size;
        gizmo.height = size;
      }
      const context = gizmo.getContext("2d");
      if (context === null) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, GIZMO_SIZE, GIZMO_SIZE);
      const centre = GIZMO_SIZE / 2;
      const radius = GIZMO_SIZE * GIZMO_RADIUS;
      context.lineWidth = 2;
      for (const end of gizmoLayout(host.camera(), GIZMO_SIZE)) {
        const color = AXIS_COLORS[end.axis[1] as "x" | "y" | "z"];
        if (end.axis[0] === "+") {
          context.strokeStyle = color;
          context.beginPath();
          context.moveTo(centre, centre);
          context.lineTo(end.x, end.y);
          context.stroke();
        }
        drawEnd(context, end, color, radius);
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
    },
    dispose: () => gizmo.remove(),
  };
}

function drawEnd(context: CanvasRenderingContext2D, end: GizmoEnd, color: string, radius: number): void {
  const positive = end.axis[0] === "+";
  context.beginPath();
  context.arc(end.x, end.y, positive ? radius : radius * 0.8, 0, Math.PI * 2);
  context.globalAlpha = end.toward < -0.2 ? 0.65 : 1;
  context.fillStyle = positive ? color : "#2a2c31";
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.stroke();
  if (positive) {
    context.fillStyle = "#15161a";
    context.font = "bold 10px ui-sans-serif, system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(end.axis[1]?.toUpperCase() ?? "", end.x, end.y + 0.5);
  }
  context.globalAlpha = 1;
}

// The navigation gizmo (ADR 0018): the world axes as the camera sees them, a circle at
// each end. A click on a circle turns the view to look along that axis. Pure layout and
// hit test; gizmoOverlay.ts draws it on a small 2D canvas and handles the pointer.
import { cameraAxes, type Camera, type ViewAxis } from "./camera.js";

/** One axis end as drawn: where on the gizmo (pixels from its top left), and how far it points at the viewer. */
export type GizmoEnd = {
  readonly axis: ViewAxis;
  readonly x: number;
  readonly y: number;
  /** From -1 (straight away) to 1 (straight at the viewer). */
  readonly toward: number;
};

const DIRECTIONS: Record<ViewAxis, readonly [number, number, number]> = {
  "+x": [1, 0, 0],
  "-x": [-1, 0, 0],
  "+y": [0, 1, 0],
  "-y": [0, -1, 0],
  "+z": [0, 0, 1],
  "-z": [0, 0, -1],
};

/** The six axis ends for a gizmo `size` pixels square, the farthest first (the order to draw them in). */
export function gizmoLayout(camera: Camera, size: number): GizmoEnd[] {
  const { right, up } = cameraAxes(camera);
  // Towards the eye from the target.
  const back = [Math.cos(camera.pitch) * Math.sin(camera.yaw), Math.sin(camera.pitch), Math.cos(camera.pitch) * Math.cos(camera.yaw)];
  const centre = size / 2;
  const arm = size * GIZMO_ARM;
  const ends: GizmoEnd[] = [];
  for (const axis of Object.keys(DIRECTIONS) as ViewAxis[]) {
    const d = DIRECTIONS[axis];
    const dot = (v: readonly number[]) => (d[0] * (v[0] as number)) + (d[1] * (v[1] as number)) + (d[2] * (v[2] as number));
    ends.push({ axis, x: centre + dot(right) * arm, y: centre - dot(up) * arm, toward: dot(back) });
  }
  return ends.sort((a, b) => a.toward - b.toward);
}

/** How far an axis end sits from the centre, as a share of the gizmo's size. */
export const GIZMO_ARM = 0.34;
/** An axis end's circle radius, as a share of the gizmo's size. */
export const GIZMO_RADIUS = 0.1;

/** The axis whose circle is under (x, y), the one nearest the viewer where circles overlap; undefined off every circle. */
export function gizmoHit(ends: readonly GizmoEnd[], x: number, y: number, size: number): ViewAxis | undefined {
  const radius = size * GIZMO_RADIUS;
  let best: GizmoEnd | undefined;
  for (const end of ends) {
    if (Math.hypot(end.x - x, end.y - y) > radius) continue;
    if (best === undefined || end.toward > best.toward) best = end;
  }
  return best?.axis;
}

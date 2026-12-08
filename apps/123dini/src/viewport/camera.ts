// The orbit camera: plain data (a target it looks at, a distance, two angles) and pure
// functions that turn it into matrices and change it from pointer input. Y is up.
import { mat4 } from "gl-matrix";
import type { Bounds } from "./bounds.js";

export type Camera = {
  /** The point the camera looks at and orbits around. */
  readonly target: readonly [number, number, number];
  /** From the target to the eye, > 0. */
  readonly distance: number;
  /** Angle around +Y, radians; 0 looks from +Z towards -Z. */
  readonly yaw: number;
  /** Angle above the XZ plane, radians: inside (-90°, 90°) while tumbling; exactly ±90° in the top and bottom views. */
  readonly pitch: number;
  /** Vertical field of view, radians (perspective). */
  readonly fovY: number;
  /** Perspective, or orthographic (ADR 0019): parallel rays, size set by `orthoHeight`. */
  readonly projection: Projection;
  /** Orthographic only: the height of the view at any depth, world units. */
  readonly orthoHeight: number;
};

export type Projection = "perspective" | "orthographic";

const MAX_PITCH = (89 * Math.PI) / 180;
const MIN_DISTANCE = 1e-4;
/** Radians of turn per pixel dragged. */
const TUMBLE_SPEED = 0.008;
/** How fast the wheel or a drag changes the distance: a factor of e per this many units. */
const DOLLY_UNITS = 500;

export const DEFAULT_CAMERA: Camera = {
  target: [0, 0, 0],
  distance: 5,
  yaw: Math.PI / 4,
  pitch: Math.PI / 6,
  fovY: Math.PI / 4,
  projection: "perspective",
  orthoHeight: 2 * 5 * Math.tan(Math.PI / 8),
};

/** The eye position in world space. */
export function cameraEye(camera: Camera): [number, number, number] {
  const flat = Math.cos(camera.pitch) * camera.distance;
  return [
    camera.target[0] + flat * Math.sin(camera.yaw),
    camera.target[1] + Math.sin(camera.pitch) * camera.distance,
    camera.target[2] + flat * Math.cos(camera.yaw),
  ];
}

/** Unit vectors to the camera's right and up, in world space. */
export function cameraAxes(camera: Camera): { right: [number, number, number]; up: [number, number, number] } {
  const right: [number, number, number] = [Math.cos(camera.yaw), 0, -Math.sin(camera.yaw)];
  const up: [number, number, number] = [
    -Math.sin(camera.pitch) * Math.sin(camera.yaw),
    Math.cos(camera.pitch),
    -Math.sin(camera.pitch) * Math.cos(camera.yaw),
  ];
  return { right, up };
}

/** World → view space. */
export function viewMatrix(camera: Camera): mat4 {
  // The camera's own up, not world Y: it stays defined looking straight down.
  return mat4.lookAt(mat4.create(), cameraEye(camera), camera.target, cameraAxes(camera).up);
}

/** View → clip space for a viewport of the given width / height; near and far follow the distance. */
export function projectionMatrix(camera: Camera, aspect: number): mat4 {
  const near = camera.distance * 0.01;
  const far = camera.distance * 1000;
  const ratio = aspect > 0 ? aspect : 1;
  if (camera.projection === "orthographic") {
    const halfY = camera.orthoHeight / 2;
    return mat4.ortho(mat4.create(), -halfY * ratio, halfY * ratio, -halfY, halfY, near, far);
  }
  return mat4.perspective(mat4.create(), camera.fovY, ratio, near, far);
}

/**
 * The same view direction, moved so the bounds fill the view of a viewport with this
 * width / height, whichever of its sides is narrower. Undefined bounds frame the unit
 * cube at the origin.
 */
export function frameBounds(camera: Camera, bounds: Bounds | undefined, aspect = 1): Camera {
  const min = bounds?.min ?? [-0.5, -0.5, -0.5];
  const max = bounds?.max ?? [0.5, 0.5, 0.5];
  const target: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
  // A single point or a flat line still gets a sensible distance.
  const framed = Math.max(radius, 0.5);
  const ratio = aspect > 0 ? aspect : 1;
  const halfY = camera.fovY / 2;
  const halfX = Math.atan(Math.tan(halfY) * ratio);
  // Orthographic: a view whose narrower side holds the bounding sphere, with the same margin.
  const orthoHeight = (2 * framed * 1.1) / Math.min(1, ratio);
  return { ...camera, target, distance: (framed / Math.sin(Math.min(halfX, halfY))) * 1.1, orthoHeight };
}

/**
 * The camera with another projection, looking the same size at the target: the
 * orthographic view height matches the perspective view's height at the target's depth.
 */
export function withProjection(camera: Camera, projection: Projection): Camera {
  if (projection === camera.projection) return camera;
  const heightPerDistance = 2 * Math.tan(camera.fovY / 2);
  if (projection === "orthographic") return { ...camera, projection, orthoHeight: camera.distance * heightPerDistance };
  return { ...camera, projection, distance: Math.max(MIN_DISTANCE, camera.orthoHeight / heightPerDistance) };
}

/** Home (H): the default camera's angle, framing `bounds`. */
export function homeCamera(bounds: Bounds | undefined, aspect = 1): Camera {
  return frameBounds(DEFAULT_CAMERA, bounds, aspect);
}

/** An axis view: the camera looks from that side of the target towards it (`+y` is the top view). */
export type ViewAxis = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";

/** Yaw and pitch that put the eye on each side; top and bottom look straight down and up, with -Z and +Z up on screen. */
const AXIS_ANGLES: Record<ViewAxis, { readonly yaw: number; readonly pitch: number }> = {
  "+x": { yaw: Math.PI / 2, pitch: 0 },
  "-x": { yaw: -Math.PI / 2, pitch: 0 },
  "+y": { yaw: 0, pitch: Math.PI / 2 },
  "-y": { yaw: 0, pitch: -Math.PI / 2 },
  "+z": { yaw: 0, pitch: 0 },
  "-z": { yaw: Math.PI, pitch: 0 },
};

/** Look along an axis, framing `bounds`, in orthographic projection (ADR 0019); tumbling keeps it. */
export function axisView(camera: Camera, axis: ViewAxis, bounds: Bounds | undefined, aspect = 1): Camera {
  return frameBounds({ ...camera, ...AXIS_ANGLES[axis], projection: "orthographic" }, bounds, aspect);
}

/** Forward along the view, as a row: `x·row[0] + y·row[1] + z·row[2] + row[3]` is a world point's depth in front of the eye. */
export function depthRow(camera: Camera): [number, number, number, number] {
  const eye = cameraEye(camera);
  const fx = -Math.cos(camera.pitch) * Math.sin(camera.yaw);
  const fy = -Math.sin(camera.pitch);
  const fz = -Math.cos(camera.pitch) * Math.cos(camera.yaw);
  return [fx, fy, fz, -(fx * eye[0] + fy * eye[1] + fz * eye[2])];
}

/** Orbit around the target by a pointer drag of (dx, dy) pixels: right turns the view right, down looks from higher up. */
export function tumble(camera: Camera, dx: number, dy: number): Camera {
  const pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, camera.pitch + dy * TUMBLE_SPEED));
  return { ...camera, yaw: camera.yaw - dx * TUMBLE_SPEED, pitch };
}

/** Slide the target in the view plane so what is under the pointer follows it, for a viewport `height` pixels high. */
export function pan(camera: Camera, dx: number, dy: number, height: number): Camera {
  const viewHeight = camera.projection === "orthographic" ? camera.orthoHeight : 2 * camera.distance * Math.tan(camera.fovY / 2);
  const perPixel = viewHeight / Math.max(1, height);
  const { right, up } = cameraAxes(camera);
  const sx = -dx * perPixel;
  const sy = dy * perPixel;
  return {
    ...camera,
    target: [
      camera.target[0] + right[0] * sx + up[0] * sy,
      camera.target[1] + right[1] * sx + up[1] * sy,
      camera.target[2] + right[2] * sx + up[2] * sy,
    ],
  };
}

/** Move towards (amount < 0) or away from (amount > 0) the target; a wheel's deltaY or a drag's pixels. Orthographic: zoom, the view height. */
export function dolly(camera: Camera, amount: number): Camera {
  const factor = Math.exp(amount / DOLLY_UNITS);
  if (camera.projection === "orthographic") return { ...camera, orthoHeight: Math.max(MIN_DISTANCE, camera.orthoHeight * factor) };
  return { ...camera, distance: Math.max(MIN_DISTANCE, camera.distance * factor) };
}

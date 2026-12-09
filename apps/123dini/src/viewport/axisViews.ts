// Axis views and the way back (ADR 0018): looking along an axis keeps the free view it
// left, so Space+1 returns to it; a second axis view in a row keeps the first free view.
// Pure; mountViewport.ts holds the state.
import type { Bounds } from "./bounds.js";
import { axisView, type Camera, type ViewAxis } from "./camera.js";

export type AxisMemory = {
  /** The free view before the last axis view. */
  readonly beforeAxis: Camera | undefined;
  /** The angles of that axis view: a camera still at them is still in it. */
  readonly axisAngles: { readonly yaw: number; readonly pitch: number } | undefined;
};

export const NO_AXIS_MEMORY: AxisMemory = { beforeAxis: undefined, axisAngles: undefined };

/** Look along an axis, framing `bounds`; the view before is kept unless it was the last axis view itself. */
export function lookAlongAxis(memory: AxisMemory, camera: Camera, axis: ViewAxis, bounds: Bounds | undefined, aspect: number): { readonly camera: Camera; readonly memory: AxisMemory } {
  const inAxisView = memory.axisAngles !== undefined && camera.yaw === memory.axisAngles.yaw && camera.pitch === memory.axisAngles.pitch;
  const beforeAxis = inAxisView ? memory.beforeAxis : camera;
  const next = axisView(camera, axis, bounds, aspect);
  return { camera: next, memory: { beforeAxis, axisAngles: { yaw: next.yaw, pitch: next.pitch } } };
}

/** Space+1: the free view before the last axis view, or undefined when there is none. */
export function backToFreeView(memory: AxisMemory): { readonly camera: Camera; readonly memory: AxisMemory } | undefined {
  if (memory.beforeAxis === undefined) return undefined;
  return { camera: memory.beforeAxis, memory: { beforeAxis: memory.beforeAxis, axisAngles: undefined } };
}

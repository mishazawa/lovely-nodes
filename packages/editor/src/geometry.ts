/** A point in network space (or screen space, where a name says so). */
export type Point = { readonly x: number; readonly y: number };

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** Node box size in network units; nodes stay small because parms live in the Parameter panel. */
export const NODE_WIDTH = 150;
export const NODE_HEIGHT = 30;
/** Width of the bypass (left) and display (right) flag strips. */
export const FLAG_WIDTH = 14;
/** Drawn port radius, and the larger radius that picks a port up. */
export const PORT_RADIUS = 5;
export const PORT_HIT_RADIUS = 8;
/** How far from a wire's curve a click still picks the wire. */
export const WIRE_HIT_WIDTH = 6;

/** Ports are spread evenly along the top (inputs) or bottom (outputs) edge. */
export function portOffsetX(index: number, count: number): number {
  return (NODE_WIDTH * (index + 1)) / (count + 1);
}

export function rectContains(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

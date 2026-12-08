/** A point in network space (or screen space, where a name says so). */
export type Point = { readonly x: number; readonly y: number };

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** Node box size in network units; nodes stay small because parms live in the Parameter panel. */
export const NODE_WIDTH = 150;
export const NODE_HEIGHT = 30;
/**
 * Width of one flag strip. A box has two strips on each side, as in Houdini:
 * bypass then lock on the left edge, template then display on the right edge.
 */
export const FLAG_WIDTH = 14;
/** The flag strips on one side of a box. */
export const FLAG_SIDE_WIDTH = 2 * FLAG_WIDTH;
/** Drawn port radius, and the larger radius that picks a port up. */
export const PORT_RADIUS = 5;
export const PORT_HIT_RADIUS = 8;
/** How far from a wire's curve a click still picks the wire. */
export const WIRE_HIT_WIDTH = 6;

/** Radius of a dot (ADR 0015), drawn centred where a node box would be; its input sits on top, its output below. */
export const DOT_RADIUS = 8;

/** Drawn thickness of a multi-input bar. */
export const MULTI_BAR_HEIGHT = 6;

/** Ports are spread evenly along the top (inputs) or bottom (outputs) edge. */
export function portOffsetX(index: number, count: number): number {
  return (NODE_WIDTH * (index + 1)) / (count + 1);
}

/**
 * Top-edge layout of a node type with a multi-input (Houdini's Merge): between
 * the flag strips, each of the `fixed` inputs gets one column and the
 * multi-input bar two, to its right. With no fixed inputs the bar spans the
 * whole edge between the flags.
 */
export function multiInputLayout(fixed: number): { fixedX: (index: number) => number; barX: number; barWidth: number } {
  const inner = NODE_WIDTH - 2 * FLAG_SIDE_WIDTH;
  const column = inner / (fixed + 2);
  const barX = fixed === 0 ? FLAG_SIDE_WIDTH : FLAG_SIDE_WIDTH + column * fixed;
  return {
    fixedX: (index) => FLAG_SIDE_WIDTH + column * (index + 0.5),
    barX,
    barWidth: NODE_WIDTH - FLAG_SIDE_WIDTH - barX,
  };
}

/**
 * Offset along a multi-input bar of wire end `position` (0 for its first wire)
 * when it holds `count` wires: `count + 1` evenly spread slots, the last one
 * left free for the next wire.
 */
export function multiSlotOffset(position: number, count: number, barWidth: number): number {
  return (barWidth * (position + 1)) / (count + 2);
}

export function rectContains(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

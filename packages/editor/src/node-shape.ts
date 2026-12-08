import type { NodeShape } from "@lovely-nodes/core";
import type { Point, Rect } from "./geometry.js";

/** The shapes the palette under Shift+Z offers, in order (ADR 0034); `rectangle` is the default. */
export const NODE_SHAPES: readonly NodeShape[] = ["rectangle", "pill", "hexagon", "funnel-down", "arrow-down"];

/** The name people read for each shape: the palette's tooltips. */
export const SHAPE_LABELS: Readonly<Record<NodeShape, string>> = {
  rectangle: "Rectangle",
  pill: "Pill",
  hexagon: "Hexagon",
  "funnel-down": "Funnel",
  "arrow-down": "Arrow",
};

export function isNodeShape(value: unknown): value is NodeShape {
  return typeof value === "string" && (NODE_SHAPES as readonly string[]).includes(value);
}

/** How far a hexagon's points stick out past its straight edges, at most. */
export const HEXAGON_POINT = 10;
/** How far a funnel's bottom edge is pulled in at each side, at most. */
export const FUNNEL_INSET = 12;
/** How far below its sides an arrow's point reaches, at most. */
export const ARROW_DEPTH = 8;

/**
 * The outline of a node of `shape` drawn in `box` (ADR 0034): a rounded
 * rectangle of `radius`, or a convex polygon (clockwise from the top left)
 * whose corners the drawer rounds a little. Every shape fits the box exactly
 * and keeps its top and bottom centres, where the ports are.
 */
export type ShapeOutline =
  | { readonly kind: "round-rect"; readonly rect: Rect; readonly radius: number }
  | { readonly kind: "polygon"; readonly points: readonly Point[] };

export function shapeOutline(shape: NodeShape, box: Rect): ShapeOutline {
  const { x, y, width, height } = box;
  const right = x + width;
  const bottom = y + height;
  switch (shape) {
    case "rectangle":
      return { kind: "round-rect", rect: box, radius: 4 };
    case "pill":
      return { kind: "round-rect", rect: box, radius: Math.min(width, height) / 2 };
    case "hexagon": {
      const point = Math.min(HEXAGON_POINT, width / 4);
      const middle = y + height / 2;
      return {
        kind: "polygon",
        points: [
          { x: x + point, y },
          { x: right - point, y },
          { x: right, y: middle },
          { x: right - point, y: bottom },
          { x: x + point, y: bottom },
          { x, y: middle },
        ],
      };
    }
    case "funnel-down": {
      const inset = Math.min(FUNNEL_INSET, width / 4);
      return {
        kind: "polygon",
        points: [
          { x, y },
          { x: right, y },
          { x: right - inset, y: bottom },
          { x: x + inset, y: bottom },
        ],
      };
    }
    case "arrow-down": {
      const depth = Math.min(ARROW_DEPTH, height / 2);
      return {
        kind: "polygon",
        points: [
          { x, y },
          { x: right, y },
          { x: right, y: bottom - depth },
          { x: x + width / 2, y: bottom },
          { x, y: bottom - depth },
        ],
      };
    }
  }
}

/**
 * An SVG path of `outline` (for the shape palette's previews): a polygon's
 * points as straight edges, a rounded rectangle with arcs at its corners.
 */
export function outlineSvgPath(outline: ShapeOutline): string {
  if (outline.kind === "polygon") {
    return `${outline.points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ")} Z`;
  }
  const { x, y, width, height } = outline.rect;
  const r = Math.min(outline.radius, width / 2, height / 2);
  return (
    `M${x + r} ${y} H${x + width - r} A${r} ${r} 0 0 1 ${x + width} ${y + r} V${y + height - r} ` +
    `A${r} ${r} 0 0 1 ${x + width - r} ${y + height} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + height - r} ` +
    `V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`
  );
}

import { ROOT, type Path } from "@lovely-nodes/core";
import type { Point, Rect } from "./geometry.js";

/**
 * What the network view looks at: which network, and one translate + scale
 * mapping network space to screen space (`screen = network * scale + {x, y}`).
 */
export type View = {
  readonly network: Path;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
};

export type ViewportSize = { readonly width: number; readonly height: number };

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;
/** Framing never zooms in past this, so a lone node is not blown up. */
export const MAX_FRAME_SCALE = 1.5;
export const FRAME_PADDING = 40;

export function initialView(network: Path = ROOT): View {
  return { network, x: 0, y: 0, scale: 1 };
}

export function toNetwork(view: View, screen: Point): Point {
  return { x: (screen.x - view.x) / view.scale, y: (screen.y - view.y) / view.scale };
}

export function toScreen(view: View, point: Point): Point {
  return { x: point.x * view.scale + view.x, y: point.y * view.scale + view.y };
}

export function panView(view: View, dx: number, dy: number): View {
  return { ...view, x: view.x + dx, y: view.y + dy };
}

/** Zooms by `factor`, keeping the network point under `screen` (the cursor) in place. */
export function zoomView(view: View, screen: Point, factor: number): View {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  const ratio = scale / view.scale;
  return {
    ...view,
    scale,
    x: screen.x - (screen.x - view.x) * ratio,
    y: screen.y - (screen.y - view.y) * ratio,
  };
}

/** Fits `bounds` into the viewport, centred; with no bounds, returns to the origin at scale 1. */
export function frameView(view: View, bounds: Rect | null, viewport: ViewportSize): View {
  if (bounds === null) return { ...view, x: viewport.width / 2, y: viewport.height / 2, scale: 1 };
  const room = {
    width: Math.max(1, viewport.width - FRAME_PADDING * 2),
    height: Math.max(1, viewport.height - FRAME_PADDING * 2),
  };
  const fit = Math.min(room.width / Math.max(1, bounds.width), room.height / Math.max(1, bounds.height));
  const scale = clamp(fit, MIN_SCALE, MAX_FRAME_SCALE);
  const centre = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  return {
    ...view,
    scale,
    x: viewport.width / 2 - centre.x * scale,
    y: viewport.height / 2 - centre.y * scale,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

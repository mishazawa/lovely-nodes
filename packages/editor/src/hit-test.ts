import type { InputRef } from "@lovely-nodes/core";
import { distance, rectContains, type Point } from "./geometry.js";
import type { HitRegion, Scene } from "./scene.js";

/** The topmost hit region under `point` (network space), or null for empty space. */
export function hitTest(scene: Scene, point: Point): HitRegion | null {
  for (let index = scene.hits.length - 1; index >= 0; index--) {
    const hit = scene.hits[index];
    if (hit !== undefined && contains(hit, point)) return hit;
  }
  return null;
}

/**
 * The wire under `point` whatever lies on top of it (a dragged node does),
 * with the same tolerance as clicking a wire; the nearest one when several
 * are. Null when there is none.
 */
export function wireUnder(scene: Scene, point: Point): InputRef | null {
  let nearest: InputRef | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const hit of scene.hits) {
    if (hit.kind !== "wire") continue;
    const gap = distanceToPolyline(hit.points, point);
    if (gap <= hit.width && gap < best) {
      best = gap;
      nearest = hit.to;
    }
  }
  return nearest;
}

function contains(hit: HitRegion, point: Point): boolean {
  switch (hit.kind) {
    case "node":
    case "flag":
    case "multi-input":
    case "item":
      return rectContains(hit.rect, point);
    case "input":
    case "output":
      return distance(hit.centre, point) <= hit.radius;
    case "wire":
      return nearPolyline(hit.points, point, hit.width);
  }
}

function nearPolyline(points: readonly Point[], point: Point, width: number): boolean {
  return distanceToPolyline(points, point) <= width;
}

function distanceToPolyline(points: readonly Point[], point: Point): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    if (a !== undefined && b !== undefined) nearest = Math.min(nearest, distanceToSegment(point, a, b));
  }
  return nearest;
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, a);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

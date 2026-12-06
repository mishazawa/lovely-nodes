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
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    if (a !== undefined && b !== undefined && distanceToSegment(point, a, b) <= width) return true;
  }
  return false;
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, a);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

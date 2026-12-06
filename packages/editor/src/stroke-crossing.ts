import type { Point, Rect } from "./geometry.js";
import { sampleWire, type SceneCurve } from "./scene.js";

/**
 * Where a free-hand stroke (a polyline in network space) crosses wire curves
 * and node boxes. Pure geometry, shared by the knife (cut wires) and the wire
 * stroke (visit nodes). A wire
 * curve is tested as the polyline `sampleWire` gives, the same one clicking
 * a wire hit-tests. Touching counts as crossing: a stroke that ends on a wire,
 * or runs through a wire's end, crosses it; a stroke that touches a box's edge,
 * or starts inside it, crosses the box. A zero-length stroke segment (a click
 * without movement) crosses nothing.
 */

/** True when segments `a1`–`a2` and `b1`–`b2` meet, ends included. A zero-length `a` meets nothing. */
export function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  if (a1.x === a2.x && a1.y === a2.y) return false;
  const d1 = orientation(b1, b2, a1);
  const d2 = orientation(b1, b2, a2);
  const d3 = orientation(a1, a2, b1);
  const d4 = orientation(a1, a2, b2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  // Touching or collinear: one end lies on the other segment.
  if (d1 === 0 && onSegment(b1, b2, a1)) return true;
  if (d2 === 0 && onSegment(b1, b2, a2)) return true;
  if (d3 === 0 && onSegment(a1, a2, b1)) return true;
  if (d4 === 0 && onSegment(a1, a2, b2)) return true;
  return false;
}

/** True when the segment `a`–`b` meets the polyline `points` anywhere. */
export function segmentCrossesPolyline(a: Point, b: Point, points: readonly Point[]): boolean {
  for (let index = 1; index < points.length; index++) {
    const p = points[index - 1];
    const q = points[index];
    if (p !== undefined && q !== undefined && segmentsIntersect(a, b, p, q)) return true;
  }
  return false;
}

/** True when the stroke polyline meets the polyline `points` anywhere. */
export function strokeCrossesPolyline(stroke: readonly Point[], points: readonly Point[]): boolean {
  for (let index = 1; index < stroke.length; index++) {
    const a = stroke[index - 1];
    const b = stroke[index];
    if (a !== undefined && b !== undefined && segmentCrossesPolyline(a, b, points)) return true;
  }
  return false;
}

/** True when the segment `a`–`b` (one step of a stroke) crosses the wire curve. */
export function segmentCrossesCurve(a: Point, b: Point, curve: SceneCurve): boolean {
  return segmentCrossesPolyline(a, b, sampleWire(curve));
}

/** True when the stroke crosses the wire curve. */
export function strokeCrossesCurve(stroke: readonly Point[], curve: SceneCurve): boolean {
  return strokeCrossesPolyline(stroke, sampleWire(curve));
}

/**
 * The wires the stroke crosses, each once, in the order given. A stroke that
 * crosses one wire several times, or crosses itself, still lists it once.
 */
export function wiresCrossed<W extends SceneCurve>(stroke: readonly Point[], wires: readonly W[]): W[] {
  return wires.filter((wire) => strokeCrossesCurve(stroke, wire));
}

/**
 * Where the segment `a`–`b` first meets the rectangle, edges included, as the
 * fraction of the way from `a` to `b` (0 when `a` lies inside). Null when it
 * misses, or the segment has zero length. Clips the segment against each of
 * the rectangle's four sides in turn (Liang–Barsky).
 */
export function segmentEntersRect(a: Point, b: Point, rect: Rect): number | null {
  if (a.x === b.x && a.y === b.y) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Each side as (p, q): the segment stays inside that side while p·t ≤ q.
  const sides: readonly (readonly [number, number])[] = [
    [-dx, a.x - rect.x],
    [dx, rect.x + rect.width - a.x],
    [-dy, a.y - rect.y],
    [dy, rect.y + rect.height - a.y],
  ];
  let enter = 0;
  let leave = 1;
  for (const [p, q] of sides) {
    if (p === 0) {
      // Parallel to this side: wholly outside it, or never crossing it.
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > leave) return null;
      if (t > enter) enter = t;
    } else {
      if (t < enter) return null;
      if (t < leave) leave = t;
    }
  }
  return enter;
}

/** True when the stroke meets the rectangle anywhere. */
export function strokeCrossesRect(stroke: readonly Point[], rect: Rect): boolean {
  for (let index = 1; index < stroke.length; index++) {
    const a = stroke[index - 1];
    const b = stroke[index];
    if (a !== undefined && b !== undefined && segmentEntersRect(a, b, rect) !== null) return true;
  }
  return false;
}

/** Sign of the turn from `p`→`q` to `p`→`r`: positive, negative, or 0 when the three are collinear. */
function orientation(p: Point, q: Point, r: Point): number {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
}

/** For `r` collinear with `p`–`q`: true when it lies within the segment's bounds. */
function onSegment(p: Point, q: Point, r: Point): boolean {
  return Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
}

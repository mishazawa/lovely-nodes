import { describe, expect, it } from "vitest";
import type { Point } from "./geometry.js";
import type { SceneCurve } from "./scene.js";
import { segmentEntersRect, segmentsIntersect, strokeCrossesCurve, strokeCrossesRect, wiresCrossed } from "./stroke-crossing.js";

const p = (x: number, y: number): Point => ({ x, y });

/** A straight wire: control points on the line. */
function straight(start: Point, end: Point): SceneCurve {
  return { start, control1: start, control2: end, end };
}

/** A wire as the scene draws it from (0,0) down to (100,200): it leaves and arrives vertically. */
const curved: SceneCurve = { start: p(0, 0), control1: p(0, 100), control2: p(100, 100), end: p(100, 200) };

describe("segmentsIntersect", () => {
  it("finds a proper crossing", () => {
    expect(segmentsIntersect(p(0, 0), p(10, 10), p(0, 10), p(10, 0))).toBe(true);
  });

  it("misses parallel and apart segments", () => {
    expect(segmentsIntersect(p(0, 0), p(10, 0), p(0, 5), p(10, 5))).toBe(false);
    expect(segmentsIntersect(p(0, 0), p(10, 10), p(20, 0), p(30, 10))).toBe(false);
  });

  it("counts touching ends and collinear overlap", () => {
    expect(segmentsIntersect(p(0, 0), p(10, 0), p(10, 0), p(10, 10))).toBe(true);
    expect(segmentsIntersect(p(0, 0), p(10, 0), p(5, 0), p(20, 0))).toBe(true);
  });

  it("never counts a zero-length segment", () => {
    expect(segmentsIntersect(p(5, 0), p(5, 0), p(0, 0), p(10, 0))).toBe(false);
  });
});

describe("strokeCrossesCurve", () => {
  it("crosses a straight wire", () => {
    const wire = straight(p(0, 0), p(0, 100));
    expect(strokeCrossesCurve([p(-20, 50), p(20, 50)], wire)).toBe(true);
    expect(strokeCrossesCurve([p(-20, 50), p(-5, 50)], wire)).toBe(false);
  });

  it("follows a curved wire, not the chord between its ends", () => {
    // At t = 0.25 the curve is near (15.6, 59.4), while the chord there is at x ≈ 29.7.
    expect(strokeCrossesCurve([p(5, 59.4), p(25, 59.4)], curved)).toBe(true);
    expect(strokeCrossesCurve([p(25, 59.4), p(35, 59.4)], curved)).toBe(false);
  });

  it("crosses when a free-hand stroke bends across it", () => {
    expect(strokeCrossesCurve([p(-30, 20), p(-10, 60), p(60, 80), p(90, 140)], curved)).toBe(true);
  });

  it("counts a stroke touching a wire end", () => {
    const wire = straight(p(0, 0), p(0, 100));
    expect(strokeCrossesCurve([p(-20, 100), p(0, 100)], wire)).toBe(true);
    expect(strokeCrossesCurve([p(-20, 110), p(20, 110)], wire)).toBe(false);
  });

  it("crosses nothing with a single point", () => {
    expect(strokeCrossesCurve([p(0, 50)], straight(p(0, 0), p(0, 100)))).toBe(false);
  });
});

describe("wiresCrossed", () => {
  const left = { name: "left", ...straight(p(0, 0), p(0, 100)) };
  const right = { name: "right", ...straight(p(100, 0), p(100, 100)) };

  it("lists each crossed wire once, in the given order", () => {
    expect(wiresCrossed([p(-10, 50), p(110, 50)], [left, right]).map((wire) => wire.name)).toEqual(["left", "right"]);
  });

  it("lists a wire once when a self-crossing stroke goes over it several times", () => {
    // A loop: across the left wire, round, and back across it, crossing its own path.
    const stroke = [p(-20, 20), p(20, 60), p(20, 20), p(-20, 60)];
    expect(wiresCrossed(stroke, [left, right]).map((wire) => wire.name)).toEqual(["left"]);
  });

  it("finds nothing when a self-crossing stroke stays clear of every wire", () => {
    const stroke = [p(20, 20), p(60, 60), p(60, 20), p(20, 60)];
    expect(wiresCrossed(stroke, [left, right])).toEqual([]);
  });
});

describe("segmentEntersRect / strokeCrossesRect", () => {
  const box = { x: 10, y: 10, width: 20, height: 10 };

  it("gives the fraction of the way where the segment enters", () => {
    expect(segmentEntersRect(p(0, 15), p(40, 15), box)).toBe(0.25);
    expect(segmentEntersRect(p(20, 0), p(20, 40), box)).toBe(0.25);
  });

  it("is 0 when the segment starts inside the box", () => {
    expect(segmentEntersRect(p(15, 15), p(100, 100), box)).toBe(0);
  });

  it("counts touching an edge or a corner", () => {
    expect(segmentEntersRect(p(0, 10), p(40, 10), box)).toBe(0.25);
    expect(segmentEntersRect(p(0, 0), p(10, 10), box)).toBe(1);
  });

  it("misses a segment that passes by, or stops short", () => {
    expect(segmentEntersRect(p(0, 25), p(40, 25), box)).toBeNull();
    expect(segmentEntersRect(p(0, 0), p(40, 5), box)).toBeNull();
    expect(segmentEntersRect(p(0, 15), p(5, 15), box)).toBeNull();
  });

  it("a zero-length segment crosses nothing, even inside", () => {
    expect(segmentEntersRect(p(15, 15), p(15, 15), box)).toBeNull();
  });

  it("a stroke crosses the box when any of its segments does", () => {
    expect(strokeCrossesRect([p(0, 0), p(5, 25), p(40, 15)], box)).toBe(true);
    expect(strokeCrossesRect([p(0, 0), p(5, 25), p(40, 25)], box)).toBe(false);
    expect(strokeCrossesRect([p(15, 15)], box)).toBe(false);
  });
});

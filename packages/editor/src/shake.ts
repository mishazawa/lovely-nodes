import type { Point } from "./geometry.js";

/**
 * When a drag counts as a shake (docs/editor/gestures.md "Shake a node out of a chain"):
 * `reversals` sharp reversals, each after a stroke at least `minPx` screen
 * pixels long, all within `windowMs`. A reversal is sharp when the pointer
 * leaves the end of a stroke within `turnBackDeg` degrees of straight back, so
 * going round in circles, however fast, is not a shake.
 */
export type ShakeOptions = {
  readonly reversals: number;
  readonly minPx: number;
  readonly windowMs: number;
  readonly turnBackDeg: number;
};

export const DEFAULT_SHAKE: ShakeOptions = { reversals: 3, minPx: 20, windowMs: 600, turnBackDeg: 45 };

/** A pointer position in screen pixels, at `time` milliseconds. */
export type ShakeSample = { readonly x: number; readonly y: number; readonly time: number };

/** What the detector remembers about the stroke under way; plain data, kept in the drag. */
export type ShakeTracker = {
  /** Where the stroke began: the drag's start, or the end of the stroke before. */
  readonly from: Point;
  /** The stroke's direction, a unit vector from `from` to `tip`; null until the pointer is `minPx` away from `from`. */
  readonly heading: Point | null;
  /** The farthest point of the stroke along its heading, and when the pointer was there. */
  readonly tip: Point;
  readonly tipTime: number;
  /** When each recent sharp reversal turned, oldest first; only those still inside the window. */
  readonly turns: readonly number[];
};

/** A tracker for a drag that starts at `point` (screen pixels). */
export function startShake(point: Point): ShakeTracker {
  return { from: point, heading: null, tip: point, tipTime: 0, turns: [] };
}

/**
 * Feeds one pointer sample. A stroke ends at its tip once the pointer is
 * `minPx` away from the tip without having gone further along the stroke. The
 * turn is a reversal when that way out points within `turnBackDeg` of straight
 * back along the stroke; a wider turn (a corner, an arc of a circle) only
 * starts the next stroke. `shaken` is true when `reversals` reversals turned
 * within `windowMs` of this sample. Pure.
 */
export function trackShake(tracker: ShakeTracker, sample: ShakeSample, options: ShakeOptions): { tracker: ShakeTracker; shaken: boolean } {
  const next = trackStroke(tracker, sample, options);
  return { tracker: next, shaken: next.turns.length >= options.reversals };
}

/** Whether the samples of one drag, first to last, contain a shake. */
export function detectShake(samples: readonly ShakeSample[], options: ShakeOptions = DEFAULT_SHAKE): boolean {
  const first = samples[0];
  if (first === undefined) return false;
  let tracker = startShake(first);
  for (const sample of samples.slice(1)) {
    const step = trackShake(tracker, sample, options);
    if (step.shaken) return true;
    tracker = step.tracker;
  }
  return false;
}

function trackStroke(tracker: ShakeTracker, sample: ShakeSample, options: ShakeOptions): ShakeTracker {
  const point: Point = { x: sample.x, y: sample.y };
  if (tracker.heading === null) {
    const start = direction(tracker.from, point);
    if (start.length < options.minPx) return tracker;
    return { ...tracker, heading: start.unit, tip: point, tipTime: sample.time };
  }

  const fromTip = direction(tracker.tip, point);
  const ahead = fromTip.length * dot(fromTip.unit, tracker.heading);
  if (ahead > 0) {
    // Further along the stroke: the tip moves, and the heading follows it.
    return { ...tracker, heading: direction(tracker.from, point).unit, tip: point, tipTime: sample.time };
  }
  if (fromTip.length < options.minPx) return tracker;

  // Left the tip for good: the stroke turned there. Straight back is -heading.
  const sharp = -dot(fromTip.unit, tracker.heading) >= Math.cos((options.turnBackDeg * Math.PI) / 180);
  let turns = tracker.turns;
  if (sharp) {
    const recent: number[] = [];
    for (const turn of [...tracker.turns, tracker.tipTime]) {
      if (sample.time - turn <= options.windowMs) recent.push(turn);
    }
    turns = recent;
  }
  return { from: tracker.tip, heading: fromTip.unit, tip: point, tipTime: sample.time, turns };
}

/** The distance from `a` to `b` and the unit vector that way (zero for the same point). */
function direction(a: Point, b: Point): { length: number; unit: Point } {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const length = Math.hypot(x, y);
  if (length === 0) return { length, unit: { x: 0, y: 0 } };
  return { length, unit: { x: x / length, y: y / length } };
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

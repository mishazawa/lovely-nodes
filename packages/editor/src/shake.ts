import type { Point } from "./geometry.js";

/**
 * When a drag counts as a shake (docs/editor/gestures.md "Shake a node out of a chain"):
 * `reversals` direction reversals on one axis (horizontal or vertical), each
 * stroke at least `minPx` screen pixels long, all within `windowMs`.
 */
export type ShakeOptions = {
  readonly reversals: number;
  readonly minPx: number;
  readonly windowMs: number;
};

export const DEFAULT_SHAKE: ShakeOptions = { reversals: 3, minPx: 20, windowMs: 600 };

/** A pointer position in screen pixels, at `time` milliseconds. */
export type ShakeSample = { readonly x: number; readonly y: number; readonly time: number };

/** What the detector remembers about one axis. */
type AxisTrack = {
  /** -1 or 1 while a stroke is under way; 0 before the first stroke reached `minPx`. */
  readonly direction: -1 | 0 | 1;
  /** The farthest point of the current stroke (the start point before the first stroke). */
  readonly extreme: number;
  readonly extremeTime: number;
  /** When each recent reversal turned, oldest first; only those still inside the window. */
  readonly turns: readonly number[];
};

/** The detector's state over both axes; plain data, kept in the drag. */
export type ShakeTracker = { readonly x: AxisTrack; readonly y: AxisTrack };

/** A tracker for a drag that starts at `point` (screen pixels). */
export function startShake(point: Point): ShakeTracker {
  return { x: startAxis(point.x), y: startAxis(point.y) };
}

/**
 * Feeds one pointer sample. A reversal counts when the pointer has gone back
 * at least `minPx` from the farthest point of a stroke that was itself at
 * least `minPx` long; `shaken` is true when `reversals` of them on one axis
 * turned within `windowMs` of this sample. Pure.
 */
export function trackShake(tracker: ShakeTracker, sample: ShakeSample, options: ShakeOptions): { tracker: ShakeTracker; shaken: boolean } {
  const x = trackAxis(tracker.x, sample.x, sample.time, options);
  const y = trackAxis(tracker.y, sample.y, sample.time, options);
  const shaken = x.turns.length >= options.reversals || y.turns.length >= options.reversals;
  return { tracker: { x, y }, shaken };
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

function startAxis(value: number): AxisTrack {
  return { direction: 0, extreme: value, extremeTime: 0, turns: [] };
}

function trackAxis(axis: AxisTrack, value: number, time: number, options: ShakeOptions): AxisTrack {
  if (axis.direction === 0) {
    if (Math.abs(value - axis.extreme) < options.minPx) return axis;
    return { ...axis, direction: value > axis.extreme ? 1 : -1, extreme: value, extremeTime: time };
  }
  const ahead = (value - axis.extreme) * axis.direction;
  if (ahead > 0) return { ...axis, extreme: value, extremeTime: time };
  if (-ahead < options.minPx) return axis;

  // Gone back far enough: the stroke turned at its farthest point.
  const turns: number[] = [];
  for (const turn of [...axis.turns, axis.extremeTime]) {
    if (time - turn <= options.windowMs) turns.push(turn);
  }
  return { direction: axis.direction === 1 ? -1 : 1, extreme: value, extremeTime: time, turns };
}

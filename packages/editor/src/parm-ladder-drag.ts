import type { Point } from "./geometry.js";
import { moveLadder, openLadder, type Ladder, type LadderKind } from "./parm-ladder.js";
import { startParmSliderDrag, type ParmSliderDragOptions } from "./parm-slider.js";

export type ParmLadderDragOptions = ParmSliderDragOptions & {
  readonly kind: LadderKind;
  /** The parm's value at the press. */
  readonly value: number;
  /** The press point, in screen px. */
  readonly point: Point;
};

export type ParmLadderDrag = {
  readonly getLadder: () => Ladder;
  /** The pointer moved to `point` (screen px); returns the ladder after it. */
  readonly move: (point: Point) => Ladder;
  /** The middle button came up: commits the value and closes the history entry. */
  readonly release: () => void;
  /** Esc: puts back the value from before the press and leaves no history entry. */
  readonly cancel: () => void;
};

/**
 * Starts a ladder drag on a float or int parm. It is a slider drag
 * (`startParmSliderDrag`) fed by the ladder model: one keyed history entry
 * `parm:<path>/<parm>`, a `parm/set` per changed value in `"live"` mode or one
 * on release in `"release"` mode.
 */
export function startParmLadderDrag(options: ParmLadderDragOptions): ParmLadderDrag {
  const drag = startParmSliderDrag(options);
  let ladder = openLadder(options.kind, options.value, options.point);
  let done = false;

  return {
    getLadder: () => ladder,
    move(point) {
      if (done) return ladder;
      const next = moveLadder(ladder, point);
      if (next.value !== ladder.value) drag.step(String(next.value));
      ladder = next;
      return ladder;
    },
    release() {
      if (done) return;
      done = true;
      drag.release();
    },
    cancel() {
      if (done) return;
      done = true;
      drag.cancel();
    },
  };
}

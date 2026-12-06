import type { Point } from "./geometry.js";

/** The parm kinds that get a ladder. */
export type LadderKind = "float" | "int";

/** A float ladder's rungs, top to bottom: the step each one adds per `LADDER_STEP_PX`. */
export const FLOAT_LADDER_RUNGS: readonly number[] = [100, 10, 1, 0.1, 0.01, 0.001, 0.0001];
/** An int ladder's rungs, top to bottom. */
export const INT_LADDER_RUNGS: readonly number[] = [100, 10, 1];

/** Height of one rung on screen, in px. */
export const LADDER_RUNG_HEIGHT = 24;
/** Horizontal screen px per step of the selected rung. */
export const LADDER_STEP_PX = 10;

/**
 * A ladder drag on a number parm (Houdini's middle-mouse ladder). Screen
 * space throughout. The rungs are stacked around `origin`, the press point,
 * with the rung `1` on it. Moving onto a rung selects it; moving sideways
 * adds or subtracts steps of it, counted from `entryX`, where the pointer
 * entered that rung, starting from `entryValue`, the value reached on the rung
 * before.
 */
export type Ladder = {
  readonly kind: LadderKind;
  readonly rungs: readonly number[];
  readonly origin: Point;
  /** Index into `rungs` of the selected rung. */
  readonly rung: number;
  readonly entryX: number;
  readonly entryValue: number;
  readonly value: number;
};

export function ladderRungs(kind: LadderKind): readonly number[] {
  return kind === "int" ? INT_LADDER_RUNGS : FLOAT_LADDER_RUNGS;
}

/** The ladder a middle-mouse press at `point` opens on a parm holding `value`: rung `1` selected, no steps yet. */
export function openLadder(kind: LadderKind, value: number, point: Point): Ladder {
  const rungs = ladderRungs(kind);
  return { kind, rungs, origin: point, rung: oneRung(rungs), entryX: point.x, entryValue: value, value };
}

/** Index of the rung `1`, the one under the press point. */
function oneRung(rungs: readonly number[]): number {
  const index = rungs.indexOf(1);
  return index === -1 ? 0 : index;
}

/** The rung under screen height `y`; above the top rung it is the top one, below the bottom the bottom one. */
export function rungAt(ladder: Ladder, y: number): number {
  const offset = Math.round((y - ladder.origin.y) / LADDER_RUNG_HEIGHT);
  const index = oneRung(ladder.rungs) + offset;
  return Math.min(Math.max(index, 0), ladder.rungs.length - 1);
}

/**
 * The ladder after the pointer moved to `point`: the rung under it is
 * selected (entering a new one keeps the value reached so far and counts
 * steps from here), then every whole `LADDER_STEP_PX` of horizontal travel on
 * that rung is one step of it, right adding, left subtracting.
 */
export function moveLadder(ladder: Ladder, point: Point): Ladder {
  const rung = rungAt(ladder, point.y);
  const entered = rung === ladder.rung ? ladder : { ...ladder, rung, entryX: point.x, entryValue: ladder.value };
  const steps = Math.trunc((point.x - entered.entryX) / LADDER_STEP_PX);
  const step = entered.rungs[rung] ?? 1;
  const value = steps === 0 ? entered.entryValue : roundToRung(entered.entryValue + steps * step, step, ladder.kind);
  return value === entered.value && entered === ladder ? ladder : { ...entered, value };
}

/**
 * `value` rounded to the precision of the rung `step`: as many decimals as
 * the step has (none for 1, 10 and 100), always an integer for an int parm.
 */
export function roundToRung(value: number, step: number, kind: LadderKind): number {
  const decimals = kind === "int" ? 0 : rungDecimals(step);
  const rounded = Number(value.toFixed(decimals));
  // `toFixed` keeps the sign of a tiny negative that rounds to zero.
  return rounded === 0 ? 0 : rounded;
}

/** Decimals of a rung's step: 0 for 1 and above, 1 for 0.1, 4 for 0.0001. */
export function rungDecimals(step: number): number {
  return Math.max(0, Math.round(-Math.log10(step)));
}

/** The text a rung shows: its step, e.g. `100` or `0.001`. */
export function rungLabel(step: number): string {
  return step.toFixed(rungDecimals(step));
}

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
  const value = stepValue(entered.entryValue, steps, step, ladder.kind);
  return value === entered.value && entered === ladder ? ladder : { ...entered, value };
}

/**
 * `from` plus `steps` steps of the rung `step`, exactly: no snapping to the
 * rung (0.5 + one step of 1 is 1.5). The sum is rounded only to clear
 * floating-point noise, to the finer of `from`'s decimals and the step's
 * (0.1 + 0.2 is 0.3); an int parm's value is always an integer.
 */
export function stepValue(from: number, steps: number, step: number, kind: LadderKind): number {
  const sum = from + steps * step;
  const decimals = kind === "int" ? 0 : Math.max(valueDecimals(from), rungDecimals(step));
  const rounded = Number(sum.toFixed(decimals));
  // `toFixed` keeps the sign of a tiny negative that rounds to zero.
  return rounded === 0 ? 0 : rounded;
}

/** Most decimals kept from a value; finer digits of a stored value are noise for the ladder. */
const MAX_DECIMALS = 12;

/** Decimals in the shortest text of `value` (`0.537` → 3, `1e-7` → 7), at most `MAX_DECIMALS`. */
export function valueDecimals(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const [mantissa = "", exponent = "0"] = String(value).split("e");
  const fraction = mantissa.split(".")[1] ?? "";
  const decimals = fraction.length - Number(exponent);
  return Math.min(Math.max(decimals, 0), MAX_DECIMALS);
}

/** Decimals of a rung's step: 0 for 1 and above, 1 for 0.1, 4 for 0.0001. */
export function rungDecimals(step: number): number {
  return Math.max(0, Math.round(-Math.log10(step)));
}

/** The text a rung shows: its step, e.g. `100` or `0.001`. */
export function rungLabel(step: number): string {
  return step.toFixed(rungDecimals(step));
}

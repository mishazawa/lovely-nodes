import { isExpression, type ParmValue } from "./graph.js";
import type { ValueParmTemplate } from "./node-type.js";

/** The locked ends of an int or float parm's range (ADR 0035); an end left soft is absent. */
export type HardRange = { readonly min?: number; readonly max?: number };

/**
 * The ends of `template.range` that `lockMin` / `lockMax` lock, as Houdini's
 * strict min and max. A template with no `range` has none (`createRegistry`
 * refuses a lock without one).
 */
export function hardRangeOf(template: ValueParmTemplate): HardRange {
  const range = template.range;
  if (range === undefined) return {};
  const hard: { min?: number; max?: number } = {};
  if (template.lockMin === true) hard.min = range[0];
  if (template.lockMax === true) hard.max = range[1];
  return hard;
}

/** Whether `value` is a plain number past a locked end of the parm's range; an expression never is. */
export function outOfHardRange(template: ValueParmTemplate, value: ParmValue): boolean {
  if (isExpression(value) || typeof value !== "number") return false;
  const hard = hardRangeOf(template);
  return (hard.min !== undefined && value < hard.min) || (hard.max !== undefined && value > hard.max);
}

/** `value` brought back inside the locked ends of the parm's range; the soft ends do not clamp. */
export function clampToHardRange(template: ValueParmTemplate, value: number): number {
  const hard = hardRangeOf(template);
  if (hard.min !== undefined && value < hard.min) return hard.min;
  if (hard.max !== undefined && value > hard.max) return hard.max;
  return value;
}

/** The `parm-out-of-range` error or problem fields for `value` on `template`: the parm, the value and its locked ends. */
export function outOfRangeFields(template: ValueParmTemplate, value: number): { parm: string; value: number; min?: number; max?: number } {
  return { parm: template.name, value, ...hardRangeOf(template) };
}

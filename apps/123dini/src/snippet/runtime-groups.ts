// Run-time helpers of the group functions (functions-groups.ts): membership of
// any element of an input, and group patterns. Like every geometry read they see
// the inputs as they came in, never the run's own writes; a missing input, group
// or element reads as not a member.
//
// The pattern syntax is the geometry layer's (`patternMask`, groupPattern.ts).
import { patternMask, type ElementTable, type Geometry, type GroupClass } from "../geometry/index.js";

function tableOf(geometry: Geometry, groupClass: GroupClass): ElementTable {
  return groupClass === "point" ? geometry.points : groupClass === "vertex" ? geometry.vertices : geometry.primitives;
}

/** `inpointgroup` and its family: 1 if `element` of input `input` is in group `name`, else 0. */
export function ingroup(
  inputs: readonly (Geometry | undefined)[],
  input: number,
  groupClass: GroupClass,
  name: string,
  element: number,
): number {
  const geometry = inputs[input];
  if (geometry === undefined) return 0;
  const membership = tableOf(geometry, groupClass).groups.get(name);
  if (membership === undefined || !Number.isInteger(element)) return 0;
  return membership[element] === 1 ? 1 : 0;
}

/** `expandpointgroup` and its family: the element numbers a pattern selects, ascending. */
export function expandgroup(
  inputs: readonly (Geometry | undefined)[],
  input: number,
  groupClass: GroupClass,
  pattern: string,
): number[] {
  const geometry = inputs[input];
  if (geometry === undefined) return [];
  const mask = patternMask(tableOf(geometry, groupClass), pattern);
  const result: number[] = [];
  for (let row = 0; row < mask.length; row++) if (mask[row] === 1) result.push(row);
  return result;
}

/** `npointsgroup` and its family: how many elements a pattern selects. */
export function ngroup(inputs: readonly (Geometry | undefined)[], input: number, groupClass: GroupClass, pattern: string): number {
  const geometry = inputs[input];
  if (geometry === undefined) return 0;
  const mask = patternMask(tableOf(geometry, groupClass), pattern);
  let count = 0;
  for (let row = 0; row < mask.length; row++) count += mask[row] as number;
  return count;
}

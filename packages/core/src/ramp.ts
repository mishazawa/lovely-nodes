import { isExpression, type ParmValue } from "./graph.js";
import type { BlockParmTemplate, MultiParmTemplate, RampInterp, RampKey, RampParmTemplate } from "./node-type.js";

/**
 * Ramp parms (ADR 0042): a float curve or a colour gradient as a multiparm whose
 * block the library generates, stored flat as Houdini does (`width2pos`,
 * `width2value`, `tint2cr`, `width2interp`).
 */

export type { RampInterp, RampKey } from "./node-type.js";

/** The interpolations a key may hold, Houdini's tokens. */
export const RAMP_INTERPOLATIONS: readonly RampInterp[] = ["constant", "linear", "catmull-rom", "monotonecubic"];

const INTERPOLATION_LABELS = ["Constant", "Linear", "Catmull-Rom", "Monotone Cubic"];

/** A ramp's value at a point: a number for a float ramp, red, green and blue for a colour one. */
export type RampValue = number | readonly [number, number, number];

/** A key a node holds, with its instance number. */
export type HeldRampKey = {
  readonly index: number;
  readonly pos: number;
  readonly value: RampValue;
  readonly interp: RampInterp;
};

const blocks = new WeakMap<RampParmTemplate, MultiParmTemplate>();
const ramps = new WeakMap<MultiParmTemplate, RampParmTemplate>();

/**
 * The multiparm a ramp is stored as: its count under the ramp's name, per key
 * `name#pos`, `name#value` (a float ramp) or the colour `name#c` (a colour ramp),
 * and `name#interp`. The same object for the same template, so it can be compared.
 */
export function rampBlock(template: RampParmTemplate): MultiParmTemplate {
  const known = blocks.get(template);
  if (known !== undefined) return known;
  const block: MultiParmTemplate = {
    name: template.name,
    ...(template.label === undefined ? {} : { label: template.label }),
    type: "multi",
    default: defaultRampKeys(template).length,
    parms: keyTemplates(template, null),
    ...(template.help === undefined ? {} : { help: template.help }),
  };
  blocks.set(template, block);
  ramps.set(block, template);
  return block;
}

/** The ramp a multiparm was generated from (`rampBlock`); undefined for a multiparm of the type's own. */
export function rampOfBlock(multi: MultiParmTemplate): RampParmTemplate | undefined {
  return ramps.get(multi);
}

/** The keys a new node starts with: the template's, else two linear keys from 0 to 1 (black to white). */
export function defaultRampKeys(template: RampParmTemplate): readonly RampKey[] {
  if (template.default !== undefined) return template.default;
  if (template.ramp === "color") {
    return [
      { pos: 0, value: [0, 0, 0] },
      { pos: 1, value: [1, 1, 1] },
    ];
  }
  return [
    { pos: 0, value: 0 },
    { pos: 1, value: 1 },
  ];
}

/**
 * The block of key `index` of a multiparm generated from a ramp, its defaults
 * those of the template's key `index`, or of the last key past them; undefined
 * for any other multiparm, whose instances share its block.
 */
export function rampKeyBlock(multi: MultiParmTemplate, index: number): readonly BlockParmTemplate[] | undefined {
  const ramp = ramps.get(multi);
  if (ramp === undefined) return undefined;
  const keys = defaultRampKeys(ramp);
  return keyTemplates(ramp, keys[Math.min(index, keys.length) - 1] ?? null);
}

function keyTemplates(template: RampParmTemplate, key: RampKey | null): BlockParmTemplate[] {
  const { name } = template;
  const pos: BlockParmTemplate = { name: `${name}#pos`, label: "Point # Position", type: "float", default: key?.pos ?? 0, range: [0, 1] };
  const interp: BlockParmTemplate = {
    name: `${name}#interp`,
    label: "Point # Interpolation",
    type: "menu",
    default: key?.interp ?? "linear",
    menuItems: RAMP_INTERPOLATIONS,
    menuLabels: INTERPOLATION_LABELS,
  };
  if (template.ramp === "color") {
    const colour = typeof key?.value === "object" ? key.value : [0, 0, 0];
    return [pos, { name: `${name}#c`, label: "Point # Color", type: "color", default: 0, defaults: [...colour] }, interp];
  }
  const value = typeof key?.value === "number" ? key.value : 0;
  return [pos, { name: `${name}#value`, label: "Point # Value", type: "float", default: value }, interp];
}

/**
 * The keys a node holding `parms` has, in instance order: as many as the count
 * holds, each with its position, value and interpolation. A key with an
 * expression (or a missing value) in its position or value is left out; an
 * unknown interpolation reads as `linear`.
 */
export function rampKeysOf(template: RampParmTemplate, parms: Readonly<Record<string, ParmValue>>): HeldRampKey[] {
  const count = parms[template.name];
  const keys: HeldRampKey[] = [];
  if (typeof count !== "number" || !Number.isInteger(count)) return keys;
  for (let index = 1; index <= count; index++) {
    const prefix = `${template.name}${index}`;
    const pos = plainNumber(parms[`${prefix}pos`]);
    const value =
      template.ramp === "color"
        ? colourOf(parms[`${prefix}cr`], parms[`${prefix}cg`], parms[`${prefix}cb`])
        : plainNumber(parms[`${prefix}value`]);
    if (pos === null || value === null) continue;
    const held = parms[`${prefix}interp`];
    const interp = RAMP_INTERPOLATIONS.find((token) => token === held) ?? "linear";
    keys.push({ index, pos, value, interp });
  }
  return keys;
}

function plainNumber(value: ParmValue | undefined): number | null {
  if (value === undefined || isExpression(value) || typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function colourOf(...components: (ParmValue | undefined)[]): RampValue | null {
  const [r, g, b] = components.map(plainNumber);
  if (r === null || g === null || b === null || r === undefined || g === undefined || b === undefined) return null;
  return [r, g, b];
}

/**
 * The ramp's value at `t`. Keys are sorted by position (keeping their order
 * where positions are equal); before the first key the value is the first
 * key's, after the last the last's; each segment uses its left key's
 * interpolation (`linear` without one). A colour interpolates per component.
 * No keys give 0.
 */
export function rampValueAt(keys: readonly RampKey[], t: number): RampValue {
  if (keys.length === 0) return 0;
  const sorted = [...keys].sort((a, b) => a.pos - b.pos);
  const width = componentsOf(sorted[0]!.value).length;
  const result: number[] = [];
  for (let component = 0; component < width; component++) {
    const xs = sorted.map((key) => key.pos);
    const vs = sorted.map((key) => componentsOf(key.value)[component] ?? 0);
    result.push(valueAt(xs, vs, sorted, t));
  }
  return width === 1 ? (result[0] ?? 0) : [result[0] ?? 0, result[1] ?? 0, result[2] ?? 0];
}

function componentsOf(value: RampKey["value"]): readonly number[] {
  return typeof value === "number" ? [value] : value;
}

/** One component at `t`, from positions `xs` and values `vs` of the sorted keys. */
function valueAt(xs: readonly number[], vs: readonly number[], keys: readonly RampKey[], t: number): number {
  const last = xs.length - 1;
  if (t <= xs[0]!) return vs[0]!;
  if (t >= xs[last]!) return vs[last]!;
  let i = 0;
  while (i < last - 1 && t >= xs[i + 1]!) i++;
  const x0 = xs[i]!;
  const x1 = xs[i + 1]!;
  const v0 = vs[i]!;
  const v1 = vs[i + 1]!;
  const h = x1 - x0;
  if (h <= 0) return v1;
  const u = (t - x0) / h;
  switch (keys[i]!.interp ?? "linear") {
    case "constant":
      return v0;
    case "linear":
      return v0 + (v1 - v0) * u;
    case "catmull-rom":
      return hermite(v0, v1, catmullTangent(xs, vs, i), catmullTangent(xs, vs, i + 1), h, u);
    case "monotonecubic":
      return hermite(v0, v1, monotoneTangent(xs, vs, i), monotoneTangent(xs, vs, i + 1), h, u);
  }
}

function hermite(v0: number, v1: number, m0: number, m1: number, h: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * h * m1;
}

function slope(xs: readonly number[], vs: readonly number[], a: number, b: number): number {
  const dx = xs[b]! - xs[a]!;
  return dx <= 0 ? 0 : (vs[b]! - vs[a]!) / dx;
}

/** Catmull-Rom's tangent at key `k`: the slope between its neighbours, one-sided at an end. */
function catmullTangent(xs: readonly number[], vs: readonly number[], k: number): number {
  const before = Math.max(0, k - 1);
  const after = Math.min(xs.length - 1, k + 1);
  return slope(xs, vs, before, after);
}

/** A tangent that keeps each segment monotone (Fritsch–Carlson, PCHIP's weighted harmonic mean). */
function monotoneTangent(xs: readonly number[], vs: readonly number[], k: number): number {
  const last = xs.length - 1;
  if (k === 0) return slope(xs, vs, 0, 1);
  if (k === last) return slope(xs, vs, last - 1, last);
  const d0 = slope(xs, vs, k - 1, k);
  const d1 = slope(xs, vs, k, k + 1);
  if (d0 * d1 <= 0) return 0;
  const h0 = xs[k]! - xs[k - 1]!;
  const h1 = xs[k + 1]! - xs[k]!;
  const w0 = 2 * h1 + h0;
  const w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / d0 + w1 / d1);
}

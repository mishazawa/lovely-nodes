import { rampValueAt, type Command, type HeldRampKey, type Path, type RampValue } from "@lovely-nodes/core";

/**
 * What the Parameter panel's ramp editor decides (ADR 0042), as pure functions:
 * where the curve and the keys are drawn, what a point in the editor means, and
 * the commands that add or remove a key. The DOM is in `parm-panel.ts`.
 * Coordinates are unit space: x from 0 (left) to 1, y from 0 (top) to 1.
 */

/** Samples across the curve or the gradient. */
export const RAMP_SAMPLES = 64;

/** The values a float ramp's editor shows, low to high: 0 to 1, grown to take in every key. */
export function rampViewRange(keys: readonly HeldRampKey[]): readonly [number, number] {
  let low = 0;
  let high = 1;
  for (const key of keys) {
    if (typeof key.value !== "number") continue;
    low = Math.min(low, key.value);
    high = Math.max(high, key.value);
  }
  return [low, high];
}

/** A float value's height in unit space within `range` (the top is `high`). */
export function rampValueY(value: number, range: readonly [number, number]): number {
  const [low, high] = range;
  return high === low ? 0.5 : 1 - (value - low) / (high - low);
}

/** The float curve as SVG polyline points in unit space, sampled across 0–1. */
export function rampCurvePoints(keys: readonly HeldRampKey[], range: readonly [number, number]): string {
  const points: string[] = [];
  for (let sample = 0; sample <= RAMP_SAMPLES; sample++) {
    const t = sample / RAMP_SAMPLES;
    const value = rampValueAt(keys, t);
    points.push(`${round(t)},${round(rampValueY(typeof value === "number" ? value : value[0], range))}`);
  }
  return points.join(" ");
}

/** The gradient's colours, one CSS colour per sample cell, each taken at the cell's middle. */
export function rampGradientColours(keys: readonly HeldRampKey[]): string[] {
  const colours: string[] = [];
  for (let sample = 0; sample < RAMP_SAMPLES; sample++) colours.push(cssColour(rampValueAt(keys, (sample + 0.5) / RAMP_SAMPLES)));
  return colours;
}

/** A ramp value as a CSS colour, each component clamped to 0–1 (a float is grey). */
export function cssColour(value: RampValue): string {
  const [r, g, b] = typeof value === "number" ? [value, value, value] : value;
  const byte = (component: number): number => Math.round(Math.min(Math.max(component, 0), 1) * 255);
  return `rgb(${byte(r)}, ${byte(g)}, ${byte(b)})`;
}

/** The key a point in the editor means: its position (clamped to 0–1) and, for a float ramp, its value within `range`. */
export function rampPointKey(x: number, y: number, range: readonly [number, number]): { readonly pos: number; readonly value: number } {
  const [low, high] = range;
  const pos = Math.min(Math.max(x, 0), 1);
  return { pos: round(pos), value: round(low + (1 - y) * (high - low)) };
}

/**
 * A new key at `pos` (ADR 0042): one transaction of `multiparm/insert` after the
 * last key, then its position and its value (a float), or its colour sampled from
 * the gradient there.
 */
export function addRampKeyCommands(
  path: Path,
  ramp: { readonly name: string; readonly ramp: "float" | "color"; readonly keys: readonly HeldRampKey[]; readonly count: number },
  pos: number,
  value: number,
): Command[] {
  const index = ramp.count + 1;
  const prefix = `${ramp.name}${index}`;
  const commands: Command[] = [
    { type: "multiparm/insert", path, parm: ramp.name, index },
    { type: "parm/set", path, parm: `${prefix}pos`, value: pos },
  ];
  if (ramp.ramp === "float") {
    commands.push({ type: "parm/set", path, parm: `${prefix}value`, value });
    return commands;
  }
  const colour = ramp.keys.length === 0 ? [0, 0, 0] : rampValueAt(ramp.keys, pos);
  const [r, g, b] = typeof colour === "number" ? [colour, colour, colour] : colour;
  commands.push(
    { type: "parm/set", path, parm: `${prefix}cr`, value: round(r) },
    { type: "parm/set", path, parm: `${prefix}cg`, value: round(g) },
    { type: "parm/set", path, parm: `${prefix}cb`, value: round(b) },
  );
  return commands;
}

/** The parms a key's drag sets: position and value for a float ramp, the position only for a colour one. */
export function rampDragParms(name: string, ramp: "float" | "color", index: number): string[] {
  return ramp === "float" ? [`${name}${index}pos`, `${name}${index}value`] : [`${name}${index}pos`];
}

/** Rounded to 4 places, so stored positions and values read cleanly. */
function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

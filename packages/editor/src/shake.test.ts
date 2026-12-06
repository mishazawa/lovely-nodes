import { describe, expect, it } from "vitest";
import { DEFAULT_SHAKE, detectShake, type ShakeSample } from "./shake.js";

/**
 * Samples every 10 ms going back and forth along x between 0 and `amplitude`,
 * `strokes` strokes of `strokeMs` each, starting at x = 0.
 */
function zigzag(strokes: number, amplitude: number, strokeMs: number, axis: "x" | "y" = "x"): ShakeSample[] {
  const samples: ShakeSample[] = [];
  const steps = strokeMs / 10;
  for (let stroke = 0; stroke < strokes; stroke++) {
    for (let step = stroke === 0 ? 0 : 1; step <= steps; step++) {
      const along = (step / steps) * amplitude;
      const value = stroke % 2 === 0 ? along : amplitude - along;
      const time = stroke * strokeMs + step * 10;
      samples.push(axis === "x" ? { x: 100 + value, y: 50, time } : { x: 100, y: 50 + value, time });
    }
  }
  return samples;
}

describe("detectShake", () => {
  it("triggers on a quick back-and-forth: 3 reversals of 40 px in well under 600 ms", () => {
    expect(detectShake(zigzag(4, 40, 80))).toBe(true);
  });

  it("triggers on the vertical axis too", () => {
    expect(detectShake(zigzag(4, 40, 80, "y"))).toBe(true);
  });

  it("needs all the reversals: 2 are not a shake", () => {
    expect(detectShake(zigzag(3, 40, 80))).toBe(false);
  });

  it("ignores a slow wobble whose reversals spread over more than 600 ms", () => {
    expect(detectShake(zigzag(4, 40, 300))).toBe(false);
    expect(detectShake(zigzag(12, 40, 300))).toBe(false);
  });

  it("ignores small jitter under 20 px, however fast", () => {
    expect(detectShake(zigzag(12, 15, 30))).toBe(false);
  });

  it("ignores a long straight drag, and a diagonal one", () => {
    const straight: ShakeSample[] = [];
    const diagonal: ShakeSample[] = [];
    for (let step = 0; step <= 100; step++) {
      straight.push({ x: step * 10, y: 0, time: step * 5 });
      diagonal.push({ x: step * 10, y: step * 7, time: step * 5 });
    }
    expect(detectShake(straight)).toBe(false);
    expect(detectShake(diagonal)).toBe(false);
  });

  it("does not combine reversals of the two axes", () => {
    // Two reversals along x, then two along y: neither axis has three.
    const samples = [...zigzag(3, 40, 80, "x")];
    const last = samples[samples.length - 1];
    if (last === undefined) throw new Error("no samples");
    for (const sample of zigzag(3, 40, 80, "y")) samples.push({ x: last.x, y: sample.y, time: last.time + sample.time + 10 });
    expect(detectShake(samples)).toBe(false);
  });

  it("takes its thresholds from the options", () => {
    const quick = zigzag(4, 40, 80);
    expect(detectShake(quick, { ...DEFAULT_SHAKE, reversals: 4 })).toBe(false);
    expect(detectShake(zigzag(5, 40, 80), { ...DEFAULT_SHAKE, reversals: 4 })).toBe(true);
    expect(detectShake(quick, { ...DEFAULT_SHAKE, minPx: 50 })).toBe(false);
    expect(detectShake(zigzag(12, 15, 30), { ...DEFAULT_SHAKE, minPx: 10 })).toBe(true);
    expect(detectShake(quick, { ...DEFAULT_SHAKE, windowMs: 100 })).toBe(false);
    expect(detectShake(zigzag(4, 40, 300), { ...DEFAULT_SHAKE, windowMs: 2000 })).toBe(true);
  });
});

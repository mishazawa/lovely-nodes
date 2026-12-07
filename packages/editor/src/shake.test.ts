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

/** `turns` times round an oval `width` by `height` px, one turn in `turnMs`, a sample every 5 ms. */
function ellipse(turns: number, width: number, height: number, turnMs: number): ShakeSample[] {
  const samples: ShakeSample[] = [];
  const steps = turnMs / 5;
  for (let step = 0; step <= turns * steps; step++) {
    const angle = (step / steps) * 2 * Math.PI;
    samples.push({ x: 300 + (width / 2) * Math.cos(angle), y: 300 + (height / 2) * Math.sin(angle), time: step * 5 });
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

  it("triggers on a shake along any line, not only the two axes", () => {
    const diagonal = zigzag(4, 40, 80).map((sample) => ({ x: sample.x, y: 50 + (sample.x - 100) * 0.8, time: sample.time }));
    expect(detectShake(diagonal)).toBe(true);
  });

  it("ignores going round in circles, however fast or small", () => {
    for (const diameter of [40, 60, 100, 200, 400]) {
      for (const turnMs of [100, 200, 400]) {
        expect(detectShake(ellipse(6, diameter, diameter, turnMs)), `${String(diameter)} px, ${String(turnMs)} ms a turn`).toBe(false);
      }
    }
  });

  it("ignores a round oval, and takes a flat one for the shake it is", () => {
    expect(detectShake(ellipse(6, 120, 60, 200))).toBe(false);
    expect(detectShake(ellipse(6, 120, 20, 200))).toBe(true);
  });

  it("ignores corners: a square path turns by a right angle each time", () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 60 },
      { x: 0, y: 60 },
    ];
    const samples: ShakeSample[] = [];
    let time = 0;
    for (let lap = 0; lap < 4; lap++) {
      for (let side = 0; side < 4; side++) {
        const from = corners[side] as { x: number; y: number };
        const to = corners[(side + 1) % 4] as { x: number; y: number };
        for (let step = 0; step < 6; step++) {
          samples.push({ x: from.x + ((to.x - from.x) * step) / 6, y: from.y + ((to.y - from.y) * step) / 6, time });
          time += 5;
        }
      }
    }
    expect(detectShake(samples)).toBe(false);
  });

  it("ignores a zigzag that opens wider than the angle allowed, until the option allows it", () => {
    // Strokes of 60 px that turn back 60 degrees off the line they came along.
    const samples: ShakeSample[] = [];
    let x = 0;
    for (let stroke = 0; stroke < 6; stroke++) {
      for (let step = stroke === 0 ? 0 : 1; step <= 6; step++) {
        const along = step * 10;
        const y = stroke % 2 === 0 ? along * Math.cos(Math.PI / 6) : (60 - along) * Math.cos(Math.PI / 6);
        samples.push({ x: x + along * Math.sin(Math.PI / 6), y, time: stroke * 60 + step * 10 });
      }
      x += 60 * Math.sin(Math.PI / 6);
    }
    expect(detectShake(samples)).toBe(false);
    expect(detectShake(samples, { ...DEFAULT_SHAKE, turnBackDeg: 70 })).toBe(true);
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

import { describe, expect, it } from "vitest";
import { decodeDistance } from "./renderer.js";

/** The depth shader's packing of `distance / far` into four bytes, done on the CPU. */
function pack(fraction: number): [number, number, number, number] {
  let r = fraction;
  let g = (r * 255) % 1;
  let b = (r * 65025) % 1;
  let a = (r * 16581375) % 1;
  r -= g / 255;
  g -= b / 255;
  b -= a / 255;
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), Math.round(a * 255)];
}

describe("decodeDistance", () => {
  it("reads white as no surface", () => {
    expect(decodeDistance(255, 255, 255, 255, 100)).toBe(Infinity);
  });

  it("recovers a packed distance closely", () => {
    for (const distance of [0.5, 3, 12.25, 77]) {
      const [r, g, b, a] = pack(distance / 100);
      expect(decodeDistance(r, g, b, a, 100)).toBeCloseTo(distance, 3);
    }
  });
});

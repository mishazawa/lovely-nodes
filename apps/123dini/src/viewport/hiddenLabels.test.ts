import { describe, expect, it } from "vitest";
import { visibleLabels, type DepthMap } from "./hiddenLabels.js";
import type { NumberLabel } from "./picking.js";

/** A 10×10 map: a surface at distance `near` over columns 0–4, nothing over 5–9. */
function halfCovered(near: number): DepthMap {
  const depth = new Float32Array(100).fill(Infinity);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) depth[y * 10 + x] = near;
  return { width: 10, height: 10, depth };
}

const label = (text: string, x: number, y: number, depth: number): NumberLabel => ({ text, x, y, depth });

describe("visibleLabels", () => {
  it("hides a label behind the surface and keeps one in front of it", () => {
    const map = halfCovered(5);
    const shown = visibleLabels([label("behind", 2, 5, 8), label("front", 2, 5, 3)], map, 1);
    expect(shown.map((l) => l.text)).toEqual(["front"]);
  });

  it("keeps a label lying on the surface itself, within the tolerance", () => {
    expect(visibleLabels([label("on", 2, 5, 5.02)], halfCovered(5), 1)).toHaveLength(1);
  });

  it("keeps a label where nothing is drawn, and one on the silhouette's edge", () => {
    const map = halfCovered(5);
    const shown = visibleLabels([label("open", 8, 5, 100), label("edge", 4, 5, 9)], map, 1);
    expect(shown.map((l) => l.text)).toEqual(["open", "edge"]);
  });

  it("keeps a label at the map's border", () => {
    expect(visibleLabels([label("corner", 0, 0, 50)], halfCovered(5), 1)).toHaveLength(1);
  });

  it("scales CSS pixels to device pixels, rows counted from the bottom", () => {
    const depth = new Float32Array(100).fill(Infinity);
    for (let x = 0; x < 10; x++) for (let y = 0; y < 3; y++) depth[y * 10 + x] = 1;
    const map: DepthMap = { width: 10, height: 10, depth };
    // CSS (2, 4) × 2 = device (4, 8) from the top = row 1 from the bottom: covered.
    expect(visibleLabels([label("low", 2, 4, 5)], map, 2)).toHaveLength(0);
    expect(visibleLabels([label("high", 2, 1, 5)], map, 2)).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { nearestPointsBruteForce, type PointQuery } from "./nearestPoints.js";

const line = new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0]);

function query(x: number, more: Partial<PointQuery> = {}): PointQuery {
  return { x, y: 0, z: 0, maxDistance: Infinity, maxPoints: Infinity, ...more };
}

describe("nearestPointsBruteForce", () => {
  it("gives every point by distance with no limits", () => {
    expect(nearestPointsBruteForce(line, query(2.2))).toEqual([2, 3, 1, 0]);
  });

  it("keeps the nearest maxPoints", () => {
    expect(nearestPointsBruteForce(line, query(2.2, { maxPoints: 2 }))).toEqual([2, 3]);
    expect(nearestPointsBruteForce(line, query(-5, { maxPoints: 1 }))).toEqual([0]);
  });

  it("finds a point exactly maxDistance away, not one farther", () => {
    expect(nearestPointsBruteForce(line, query(0, { maxDistance: 1 }))).toEqual([0, 1]);
    expect(nearestPointsBruteForce(line, query(0, { maxDistance: 0.5 }))).toEqual([0]);
  });

  it("breaks ties by point number", () => {
    expect(nearestPointsBruteForce(line, query(1.5))).toEqual([1, 2, 0, 3]);
    expect(nearestPointsBruteForce(line, query(1.5, { maxPoints: 1 }))).toEqual([1]);
    const same = new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(nearestPointsBruteForce(same, query(0, { maxPoints: 2 }))).toEqual([0, 1]);
  });

  it("finds only accepted points", () => {
    expect(nearestPointsBruteForce(line, query(0, { accept: new Uint8Array([0, 1, 0, 1]) }))).toEqual([1, 3]);
  });

  it("finds nothing for no points, maxPoints below 1, a negative or NaN distance, a NaN position", () => {
    expect(nearestPointsBruteForce(new Float32Array(0), query(0))).toEqual([]);
    expect(nearestPointsBruteForce(line, query(0, { maxPoints: 0 }))).toEqual([]);
    expect(nearestPointsBruteForce(line, query(0, { maxDistance: -1 }))).toEqual([]);
    expect(nearestPointsBruteForce(line, query(0, { maxDistance: NaN }))).toEqual([]);
    expect(nearestPointsBruteForce(line, query(NaN))).toEqual([]);
  });

  it("never finds a point with a non-finite coordinate", () => {
    const broken = new Float32Array([NaN, 0, 0, 1, 0, 0, Infinity, 0, 0]);
    expect(nearestPointsBruteForce(broken, query(0))).toEqual([1]);
  });

  it("leaves the positions unchanged", () => {
    const copy = line.slice();
    nearestPointsBruteForce(line, query(1, { maxPoints: 2 }));
    expect(line).toEqual(copy);
  });
});

import { describe, expect, it } from "vitest";
import { nearestPointsBruteForce, type PointQuery } from "./nearestPoints.js";
import { nearestPointsInGrid, pointGrid } from "./pointGrid.js";

/** A deterministic pseudo-random sequence in 0 … 1 (mulberry32). */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cloud(count: number, next: () => number, scale: readonly [number, number, number] = [1, 1, 1]): Float32Array {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = next() * scale[0];
    positions[i * 3 + 1] = next() * scale[1];
    positions[i * 3 + 2] = next() * scale[2];
  }
  return positions;
}

function expectSameAsBruteForce(positions: Float32Array, queries: readonly PointQuery[]): void {
  const grid = pointGrid(positions);
  for (const q of queries) expect(nearestPointsInGrid(grid, q)).toEqual(nearestPointsBruteForce(positions, q));
}

function randomQueries(next: () => number, count: number, spread: number): PointQuery[] {
  const limits = [1, 3, 10, Infinity];
  const distances = [0.05, 0.2, 1, Infinity];
  return Array.from({ length: count }, (_, i) => ({
    x: (next() - 0.25) * spread,
    y: (next() - 0.25) * spread,
    z: (next() - 0.25) * spread,
    maxPoints: limits[i % limits.length] as number,
    maxDistance: distances[Math.floor(i / limits.length) % distances.length] as number,
  }));
}

describe("pointGrid", () => {
  it("files every finite point in exactly one cell", () => {
    const positions = cloud(500, random(1));
    positions[3] = NaN;
    const grid = pointGrid(positions);
    expect(grid.cellPoints.length).toBe(499);
    expect(Array.from(grid.cellPoints).sort((a, b) => a - b)).toEqual(Array.from({ length: 500 }, (_, i) => i).filter((i) => i !== 1));
    expect(grid.cellStart[grid.cellStart.length - 1]).toBe(499);
  });

  it("keeps memory linear: about two points per cell", () => {
    const grid = pointGrid(cloud(1000, random(2)));
    const cells = grid.cellsX * grid.cellsY * grid.cellsZ;
    expect(cells).toBeGreaterThan(100);
    expect(cells).toBeLessThanOrEqual(4 * 1000 + 8);
  });

  it("builds a grid for no points, one point and points all in one place", () => {
    for (const positions of [new Float32Array(0), new Float32Array([1, 2, 3]), new Float32Array([1, 1, 1, 1, 1, 1])]) {
      const grid = pointGrid(positions);
      expect(grid.cellsX * grid.cellsY * grid.cellsZ).toBe(1);
    }
  });
});

describe("nearestPointsInGrid", () => {
  it("gives what the brute force gives on a random cloud", () => {
    const next = random(3);
    expectSameAsBruteForce(cloud(2000, next), randomQueries(next, 400, 1.5));
  });

  it("gives what the brute force gives on a flat and on a thin cloud", () => {
    const next = random(4);
    expectSameAsBruteForce(cloud(1000, next, [10, 10, 0]), randomQueries(next, 200, 12));
    expectSameAsBruteForce(cloud(1000, next, [100, 0.01, 0.01]), randomQueries(next, 200, 120));
  });

  it("gives what the brute force gives for queries far outside the points", () => {
    const next = random(5);
    const positions = cloud(500, next);
    expectSameAsBruteForce(positions, [
      { x: 100, y: 0.5, z: 0.5, maxPoints: 3, maxDistance: Infinity },
      { x: -50, y: -50, z: 20, maxPoints: 1, maxDistance: Infinity },
      { x: 100, y: 0, z: 0, maxPoints: 3, maxDistance: 10 },
    ]);
  });

  it("breaks ties by point number, on a lattice with many equal distances", () => {
    const lattice: number[] = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) lattice.push(k, j, i);
    const positions = new Float32Array(lattice);
    const queries: PointQuery[] = [];
    for (const maxPoints of [1, 4, 7, 27, Infinity]) {
      for (const maxDistance of [1, 1.5, Infinity]) queries.push({ x: 2.5, y: 2, z: 3, maxPoints, maxDistance }, { x: 0, y: 0, z: 0, maxPoints, maxDistance });
    }
    expectSameAsBruteForce(positions, queries);
    expect(nearestPointsInGrid(pointGrid(positions), { x: 2.5, y: 0, z: 0, maxPoints: 2, maxDistance: Infinity })).toEqual([2, 3]);
  });

  it("finds only accepted points", () => {
    const next = random(6);
    const positions = cloud(300, next);
    const accept = new Uint8Array(300).map((_, i) => (i % 3 === 0 ? 1 : 0));
    expectSameAsBruteForce(positions, randomQueries(next, 50, 1).map((q) => ({ ...q, accept })));
  });

  it("finds nothing for maxPoints 0, a negative distance or a non-finite position", () => {
    const grid = pointGrid(cloud(50, random(7)));
    const q = { x: 0.5, y: 0.5, z: 0.5, maxPoints: Infinity, maxDistance: Infinity };
    expect(nearestPointsInGrid(grid, { ...q, maxPoints: 0 })).toEqual([]);
    expect(nearestPointsInGrid(grid, { ...q, maxDistance: -1 })).toEqual([]);
    expect(nearestPointsInGrid(grid, { ...q, x: NaN })).toEqual([]);
    expect(nearestPointsInGrid(grid, { ...q, y: Infinity })).toEqual([]);
    expect(nearestPointsInGrid(pointGrid(new Float32Array(0)), q)).toEqual([]);
  });

  it("leaves the positions unchanged", () => {
    const positions = cloud(100, random(8));
    const copy = positions.slice();
    nearestPointsInGrid(pointGrid(positions), { x: 0, y: 0, z: 0, maxPoints: 5, maxDistance: Infinity });
    expect(positions).toEqual(copy);
  });
});

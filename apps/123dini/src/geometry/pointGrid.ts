// A uniform grid over a set of points, to find the points nearest to a position
// without trying every one. Built once (linear in the points), then queried many
// times: a query visits the cells in growing shells around the position's cell
// and stops as soon as no unvisited cell can hold a better point.
//
// Answers exactly what `nearestPointsBruteForce` answers (nearestPoints.ts):
// point numbers by distance, ties by point number; points with a non-finite
// coordinate are left out of the grid and never found.
import {
  nearestBound,
  nearestSet,
  offerNearest,
  pointLimit,
  sortedNearest,
  type PointQuery,
} from "./nearestPoints.js";

export type PointGrid = {
  /** The positions the grid was built from, `xyz xyz …`. */
  readonly positions: Float32Array;
  /** The corner of cell (0, 0, 0). */
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  /** The edge of a (cubic) cell. */
  readonly cellSize: number;
  readonly cellsX: number;
  readonly cellsY: number;
  readonly cellsZ: number;
  /** Per cell `x + cellsX * (y + cellsY * z)`, where its points start in `cellPoints`; one more entry at the end. */
  readonly cellStart: Int32Array;
  /** Point numbers, grouped by cell, ascending within a cell. */
  readonly cellPoints: Int32Array;
  /** A distance below rounding of the grid's coordinates, so a query never stops too early. */
  readonly slack: number;
};

/** Points per cell the grid aims for, on average over the occupied extent. */
const POINTS_PER_CELL = 2;

/** Cells per axis at most, whatever the spread of the points. */
const MAX_CELLS_PER_AXIS = 1 << 10;

/** Cells per point at most, so the grid's memory stays linear in the points. */
const MAX_CELLS_PER_POINT = 4;

export function pointGrid(positions: Float32Array): PointGrid {
  const count = Math.floor(positions.length / 3);
  const finite = new Uint8Array(count);
  let finiteCount = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let point = 0; point < count; point++) {
    const x = positions[point * 3] as number;
    const y = positions[point * 3 + 1] as number;
    const z = positions[point * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    finite[point] = 1;
    finiteCount++;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (finiteCount === 0) minX = minY = minZ = maxX = maxY = maxZ = 0;

  const extents = [maxX - minX, maxY - minY, maxZ - minZ];
  let cellSize = chooseCellSize(extents, finiteCount);
  while (cellTotal(extents, cellSize) > MAX_CELLS_PER_POINT * finiteCount + 8) cellSize *= 1.25;
  const cellsX = cellsAlong(extents[0] as number, cellSize);
  const cellsY = cellsAlong(extents[1] as number, cellSize);
  const cellsZ = cellsAlong(extents[2] as number, cellSize);
  const cellCount = cellsX * cellsY * cellsZ;

  const cellOf = new Int32Array(count);
  const cellStart = new Int32Array(cellCount + 1);
  for (let point = 0; point < count; point++) {
    if (finite[point] === 0) continue;
    const ix = cellIndex(positions[point * 3] as number, minX, cellSize, cellsX);
    const iy = cellIndex(positions[point * 3 + 1] as number, minY, cellSize, cellsY);
    const iz = cellIndex(positions[point * 3 + 2] as number, minZ, cellSize, cellsZ);
    const cell = ix + cellsX * (iy + cellsY * iz);
    cellOf[point] = cell;
    cellStart[cell + 1] = (cellStart[cell + 1] as number) + 1;
  }
  for (let cell = 0; cell < cellCount; cell++) {
    cellStart[cell + 1] = (cellStart[cell + 1] as number) + (cellStart[cell] as number);
  }
  const fill = cellStart.slice(0, cellCount);
  const cellPoints = new Int32Array(finiteCount);
  for (let point = 0; point < count; point++) {
    if (finite[point] === 0) continue;
    const cell = cellOf[point] as number;
    const at = fill[cell] as number;
    cellPoints[at] = point;
    fill[cell] = at + 1;
  }
  const largest = Math.max(Math.abs(minX), Math.abs(minY), Math.abs(minZ), Math.abs(maxX), Math.abs(maxY), Math.abs(maxZ));
  return {
    positions,
    originX: minX,
    originY: minY,
    originZ: minZ,
    cellSize,
    cellsX,
    cellsY,
    cellsZ,
    cellStart,
    cellPoints,
    slack: (largest + cellSize) * 1e-9,
  };
}

/**
 * A cell edge giving about POINTS_PER_CELL points per cell over the axes the
 * points spread along (a flat grid of points gets square cells in its plane),
 * grown until no axis has more than MAX_CELLS_PER_AXIS cells.
 */
function chooseCellSize(extents: readonly number[], pointCount: number): number {
  const largest = Math.max(...extents);
  if (!(largest > 0)) return 1;
  let volume = 1;
  let dimensions = 0;
  for (const extent of extents) {
    if (extent > largest * 1e-6) {
      volume *= extent;
      dimensions++;
    }
  }
  const cells = Math.max(1, pointCount / POINTS_PER_CELL);
  let size = Math.pow(volume / cells, 1 / dimensions);
  if (!(size > 0) || !Number.isFinite(size)) size = largest;
  return Math.max(size, largest / (MAX_CELLS_PER_AXIS - 1));
}

function cellTotal(extents: readonly number[], cellSize: number): number {
  return extents.reduce((total, extent) => total * cellsAlong(extent, cellSize), 1);
}

function cellsAlong(extent: number, cellSize: number): number {
  return Math.min(MAX_CELLS_PER_AXIS, Math.floor(extent / cellSize) + 1);
}

function cellIndex(value: number, origin: number, cellSize: number, cells: number): number {
  const index = Math.floor((value - origin) / cellSize);
  return index < 0 ? 0 : index >= cells ? cells - 1 : index;
}

/**
 * The points of the grid nearest to the query: the same answer as
 * `nearestPointsBruteForce(grid.positions, query)`.
 */
export function nearestPointsInGrid(grid: PointGrid, query: PointQuery): number[] {
  const set = nearestSet(pointLimit(query.maxPoints));
  const { x, y, z } = query;
  if (set.limit === 0 || !(query.maxDistance >= 0) || grid.cellPoints.length === 0) return [];
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return [];
  const r2 = query.maxDistance * query.maxDistance;
  const { positions, cellSize, cellsX, cellsY, cellsZ, cellStart, cellPoints } = grid;
  const accept = query.accept;
  const cx = cellIndex(x, grid.originX, cellSize, cellsX);
  const cy = cellIndex(y, grid.originY, cellSize, cellsY);
  const cz = cellIndex(z, grid.originZ, cellSize, cellsZ);

  const visit = (ix: number, iy: number, iz: number): void => {
    const cell = ix + cellsX * (iy + cellsY * iz);
    const end = cellStart[cell + 1] as number;
    for (let at = cellStart[cell] as number; at < end; at++) {
      const point = cellPoints[at] as number;
      if (accept !== undefined && accept[point] === 0) continue;
      const dx = (positions[point * 3] as number) - x;
      const dy = (positions[point * 3 + 1] as number) - y;
      const dz = (positions[point * 3 + 2] as number) - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= r2) offerNearest(set, d2, point);
    }
  };

  for (let shell = 0; ; shell++) {
    const loX = Math.max(0, cx - shell), hiX = Math.min(cellsX - 1, cx + shell);
    const loY = Math.max(0, cy - shell), hiY = Math.min(cellsY - 1, cy + shell);
    const loZ = Math.max(0, cz - shell), hiZ = Math.min(cellsZ - 1, cz + shell);
    // The cells exactly `shell` cells away from (cx, cy, cz), inside the grid.
    for (let ix = loX; ix <= hiX; ix++) {
      const edgeX = Math.abs(ix - cx) === shell;
      for (let iy = loY; iy <= hiY; iy++) {
        if (edgeX || Math.abs(iy - cy) === shell) {
          for (let iz = loZ; iz <= hiZ; iz++) visit(ix, iy, iz);
        } else {
          if (cz - shell >= 0) visit(ix, iy, cz - shell);
          if (shell > 0 && cz + shell < cellsZ) visit(ix, iy, cz + shell);
        }
      }
    }
    // Every unvisited cell lies beyond one of the box's open faces: the nearest
    // such face bounds the distance of every point not yet seen.
    let gap = Infinity;
    if (loX > 0) gap = Math.min(gap, x - (grid.originX + loX * cellSize));
    if (hiX < cellsX - 1) gap = Math.min(gap, grid.originX + (hiX + 1) * cellSize - x);
    if (loY > 0) gap = Math.min(gap, y - (grid.originY + loY * cellSize));
    if (hiY < cellsY - 1) gap = Math.min(gap, grid.originY + (hiY + 1) * cellSize - y);
    if (loZ > 0) gap = Math.min(gap, z - (grid.originZ + loZ * cellSize));
    if (hiZ < cellsZ - 1) gap = Math.min(gap, grid.originZ + (hiZ + 1) * cellSize - z);
    if (gap === Infinity) break;
    gap -= grid.slack;
    if (gap <= 0) continue;
    const gap2 = gap * gap;
    if (gap2 > r2 || nearestBound(set) < gap2) break;
  }
  return sortedNearest(set);
}

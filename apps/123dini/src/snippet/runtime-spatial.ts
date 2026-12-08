// Run-time helpers of the spatial queries of the library (functions-spatial.ts):
// the points of an input nearest to a position.
//
// Each query goes through a uniform grid of the input's points (pointGrid in the
// geometry layer), built on the first query of a run against that input and
// channel and kept in the run's context (`ctx.pointSearch`). A ptgroup is a
// group pattern as `expandpointgroup` takes it, its mask cached by
// runtime-groups.ts. Like every geometry read, queries see the inputs as they
// came in.
import { nearestPointsInGrid, pointGrid, type Geometry, type PointGrid } from "../geometry/index.js";
import { patternMask } from "./runtime-groups.js";

/** What the spatial queries of one run have built so far, by input and channel. */
export type PointSearch = {
  readonly grids: Map<string, PointGrid | undefined>;
};

export function pointSearch(): PointSearch {
  return { grids: new Map() };
}

function inputGeometry(inputs: readonly (Geometry | undefined)[], input: number): Geometry | undefined {
  return Number.isInteger(input) && input >= 0 ? inputs[input] : undefined;
}

/**
 * The grid over point attribute `channel` (a vector) of input `input`, built on
 * first use; undefined for a missing input or a channel that is not a vector
 * point attribute.
 */
function gridOf(search: PointSearch, inputs: readonly (Geometry | undefined)[], input: number, channel: string): PointGrid | undefined {
  const geometry = inputGeometry(inputs, input);
  if (geometry === undefined) return undefined;
  const key = `${input}\u0000${channel}`;
  if (search.grids.has(key)) return search.grids.get(key);
  const attribute = geometry.points.attributes.get(channel);
  const grid = attribute !== undefined && attribute.type === "vector" ? pointGrid(attribute.values) : undefined;
  search.grids.set(key, grid);
  return grid;
}

/**
 * The points a ptgroup pattern selects, as a mask; undefined for every point
 * (the empty pattern). The pattern is that of `expandpointgroup`
 * (runtime-groups.ts: names, globs, `*`, numbers and ranges, `^`), and its mask
 * is cached there per input.
 */
function maskOf(geometry: Geometry, pattern: string): Uint8Array | undefined {
  if (pattern.trim() === "") return undefined;
  return patternMask(geometry.points, pattern);
}

function query(
  search: PointSearch,
  inputs: readonly (Geometry | undefined)[],
  input: number,
  group: string,
  channel: string,
  position: readonly number[],
  maxDistance: number,
  maxPoints: number,
): number[] {
  const grid = gridOf(search, inputs, input, channel);
  const geometry = inputGeometry(inputs, input);
  if (grid === undefined || geometry === undefined) return [];
  return nearestPointsInGrid(grid, {
    x: position[0] as number,
    y: position[1] as number,
    z: position[2] as number,
    maxDistance,
    maxPoints,
    accept: maskOf(geometry, group),
  });
}

/**
 * `nearpoint(geometry, [ptgroup,] pos [, maxdist])`: the point of `group`
 * nearest to `position`, not farther than `maxDistance`; -1 when there is none
 * (a missing input, no point in range).
 */
export function nearpoint(
  search: PointSearch,
  inputs: readonly (Geometry | undefined)[],
  input: number,
  group: string,
  position: readonly number[],
  maxDistance: number,
): number {
  return query(search, inputs, input, group, "P", position, maxDistance, 1)[0] ?? -1;
}

/**
 * `nearpoints(geometry, [ptgroup,] pos, maxdist [, maxpts])`: the points of
 * `group` within `maxDistance` of `position`, nearest first (ties by point
 * number), at most `maxPoints`.
 */
export function nearpoints(
  search: PointSearch,
  inputs: readonly (Geometry | undefined)[],
  input: number,
  group: string,
  position: readonly number[],
  maxDistance: number,
  maxPoints: number,
): number[] {
  return query(search, inputs, input, group, "P", position, maxDistance, maxPoints);
}

/**
 * `pcfind(geometry, [ptgroup,] channel, pos, radius, maxpoints)`: as
 * `nearpoints`, measured on point attribute `channel` (a vector, usually "P")
 * instead of the positions; a channel that is not a vector point attribute finds nothing.
 */
export function pcfind(
  search: PointSearch,
  inputs: readonly (Geometry | undefined)[],
  input: number,
  group: string,
  channel: string,
  position: readonly number[],
  radius: number,
  maxPoints: number,
): number[] {
  return query(search, inputs, input, group, channel, position, radius, maxPoints);
}

/**
 * `pcfind(…, float &distances[])`: as `pcfind`, and `distances` (the caller's
 * array, changed in place) becomes the distance of each point found, in the same
 * order. Distances are plain, not squared.
 * // houdini-check: whether Houdini's distances are squared.
 */
export function pcfinddistances(
  search: PointSearch,
  inputs: readonly (Geometry | undefined)[],
  input: number,
  group: string,
  channel: string,
  position: readonly number[],
  radius: number,
  maxPoints: number,
  distances: number[],
): number[] {
  const found = query(search, inputs, input, group, channel, position, radius, maxPoints);
  distances.length = 0;
  const attribute = inputGeometry(inputs, input)?.points.attributes.get(channel);
  if (attribute === undefined || attribute.type !== "vector") return found;
  for (let i = 0; i < found.length; i++) {
    const at = (found[i] as number) * 3;
    const dx = (attribute.values[at] as number) - (position[0] as number);
    const dy = (attribute.values[at + 1] as number) - (position[1] as number);
    const dz = (attribute.values[at + 2] as number) - (position[2] as number);
    distances.push(Math.sqrt(dx * dx + dy * dy + dz * dz));
  }
  return found;
}

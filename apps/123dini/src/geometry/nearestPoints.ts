// Finding the points nearest to a position: the query both searches answer, and
// the brute-force search, which tries every point. `pointGrid.ts` answers the
// same query faster; the brute force is the reference its tests compare against.
//
// Results are point numbers sorted by distance, ties by point number. A point
// with a non-finite coordinate is never found.

/** What to look for around a position. */
export type PointQuery = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Points farther than this are not found; a point exactly this far is. `Infinity` for no limit. */
  readonly maxDistance: number;
  /** At most this many points, the nearest; `Infinity` for no limit; below 1 finds nothing. */
  readonly maxPoints: number;
  /** When given, only points whose entry is non-zero are found. */
  readonly accept?: Uint8Array | undefined;
};

/**
 * The nearest points found so far, at most `limit`: a max-heap on
 * (squared distance, point number), so the worst one is on top and is the one
 * a better candidate replaces.
 */
export type NearestSet = {
  readonly limit: number;
  readonly distances: number[];
  readonly points: number[];
};

export function nearestSet(limit: number): NearestSet {
  return { limit, distances: [], points: [] };
}

/** Whether candidate a is farther than candidate b (ties by point number). */
function worse(d2a: number, pa: number, d2b: number, pb: number): boolean {
  return d2a > d2b || (d2a === d2b && pa > pb);
}

/** Offers a candidate at squared distance `d2`. */
export function offerNearest(set: NearestSet, d2: number, point: number): void {
  const distances = set.distances;
  const points = set.points;
  if (distances.length < set.limit) {
    let i = distances.length;
    distances.push(d2);
    points.push(point);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!worse(d2, point, distances[parent] as number, points[parent] as number)) break;
      distances[i] = distances[parent] as number;
      points[i] = points[parent] as number;
      i = parent;
    }
    distances[i] = d2;
    points[i] = point;
    return;
  }
  if (distances.length === 0 || !worse(distances[0] as number, points[0] as number, d2, point)) return;
  const n = distances.length;
  let i = 0;
  for (;;) {
    const left = 2 * i + 1;
    if (left >= n) break;
    let child = left;
    const right = left + 1;
    if (right < n && worse(distances[right] as number, points[right] as number, distances[left] as number, points[left] as number)) {
      child = right;
    }
    if (!worse(distances[child] as number, points[child] as number, d2, point)) break;
    distances[i] = distances[child] as number;
    points[i] = points[child] as number;
    i = child;
  }
  distances[i] = d2;
  points[i] = point;
}

/** The squared distance of the worst point kept, or Infinity while the set is not full. */
export function nearestBound(set: NearestSet): number {
  return set.distances.length < set.limit ? Infinity : (set.distances[0] as number);
}

/** The points of the set, nearest first, ties by point number. */
export function sortedNearest(set: NearestSet): number[] {
  const order = set.points.map((_, i) => i);
  order.sort((a, b) => {
    const da = set.distances[a] as number;
    const db = set.distances[b] as number;
    return da !== db ? da - db : (set.points[a] as number) - (set.points[b] as number);
  });
  return order.map((i) => set.points[i] as number);
}

/** The point limit as a heap size: below 1 or NaN finds nothing. */
export function pointLimit(maxPoints: number): number {
  return maxPoints >= 1 ? Math.floor(maxPoints) : 0;
}

/**
 * The points of `positions` (`xyz xyz …`) nearest to the query, trying every
 * point. Linear in the number of points; `nearestPointsInGrid` gives the same.
 */
export function nearestPointsBruteForce(positions: Float32Array, query: PointQuery): number[] {
  const set = nearestSet(pointLimit(query.maxPoints));
  if (set.limit === 0 || !(query.maxDistance >= 0)) return [];
  const r2 = query.maxDistance * query.maxDistance;
  const count = Math.floor(positions.length / 3);
  const accept = query.accept;
  for (let point = 0; point < count; point++) {
    if (accept !== undefined && accept[point] === 0) continue;
    const dx = (positions[point * 3] as number) - query.x;
    const dy = (positions[point * 3 + 1] as number) - query.y;
    const dz = (positions[point * 3 + 2] as number) - query.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (!Number.isFinite(d2) || d2 > r2) continue;
    offerNearest(set, d2, point);
  }
  return sortedNearest(set);
}

import { blocksOf, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { Point, Rect } from "./geometry.js";

/**
 * The area drawn behind a block (ADR 0030, Houdini's blob): a convex outline
 * around the boxes of its begin, metas, body and end, each grown by
 * `BLOCK_PADDING`. The drawer rounds its corners (`BLOCK_RADIUS`) and fills it
 * in the block's colour: its end's node colour (ADR 0033), else `--ln-block`. Never a hit region.
 */
export type SceneBlock = {
  /** The block's end, which names it. */
  readonly end: Path;
  /** The convex hull of the grown member boxes, its corners in order around it, no three in a line. */
  readonly outline: readonly Point[];
  /** The outline's bounding box, for culling. */
  readonly bounds: Rect;
  /** The end's node colour (its own or its type's, ADR 0033), or null for `--ln-block`. */
  readonly colour: string | null;
};

/** How far the area reaches past each member's box, in network units. */
export const BLOCK_PADDING = 14;

/** The radius the drawer rounds the outline's corners with, at most half of an edge. */
export const BLOCK_RADIUS = 12;

/**
 * The areas of the blocks of `network` (core's `blocksOf`), one per block with
 * at least one member drawn; `boxOf` gives a drawn node's box (undefined for a
 * node not drawn: no position, hidden in a collapsed network box) and `colourOf`
 * a node's colour (null for none), read for each end. Nested and
 * parallel blocks give overlapping areas. Linear in the members, plus the sort
 * of each hull.
 */
export function blockAreas(
  graph: Graph,
  types: NodeTypeRegistry,
  network: Path,
  boxOf: (path: Path) => Rect | undefined,
  colourOf: (path: Path) => string | null = () => null,
): SceneBlock[] {
  const areas: SceneBlock[] = [];
  for (const block of blocksOf(graph, network, types)) {
    const corners: Point[] = [];
    for (const member of [block.begin, ...block.metas, ...block.body, block.end]) {
      const box = boxOf(member);
      if (box !== undefined) corners.push(...grownCorners(box, BLOCK_PADDING));
    }
    if (corners.length === 0) continue;
    const outline = convexHull(corners);
    areas.push({ end: block.end, outline, bounds: boundsOfPoints(outline), colour: colourOf(block.end) });
  }
  return areas;
}

/** The four corners of `box` grown by `padding` on every side. */
function grownCorners(box: Rect, padding: number): Point[] {
  const left = box.x - padding;
  const top = box.y - padding;
  const right = box.x + box.width + padding;
  const bottom = box.y + box.height + padding;
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/**
 * The convex hull of `points` (Andrew's monotone chain): its corners in order,
 * without points on its edges; one point or two for degenerate input.
 */
export function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 2) return sorted;
  const lower: Point[] = [];
  for (const point of sorted) pushTurning(lower, point);
  const upper: Point[] = [];
  for (const point of [...sorted].reverse()) pushTurning(upper, point);
  // Each chain ends where the other starts.
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/** Adds `point` to a hull chain, first dropping the points it would leave in a dent or on a line. */
function pushTurning(chain: Point[], point: Point): void {
  while (chain.length >= 2) {
    const a = chain[chain.length - 2];
    const b = chain[chain.length - 1];
    if (a === undefined || b === undefined || turn(a, b, point) > 0) break;
    chain.pop();
  }
  chain.push(point);
}

/** The z of the cross product (b − a) × (c − b): positive when a → b → c turns one way, 0 in a line. */
function turn(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

function boundsOfPoints(points: readonly Point[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

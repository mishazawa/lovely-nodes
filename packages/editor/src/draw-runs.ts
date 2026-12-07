import { PORT_RADIUS, type Rect } from "./geometry.js";
import { rectsMeet } from "./scene-cull.js";
import type { SceneNode } from "./scene.js";

/** Grid cell size (network units) for finding nodes that overlap. */
const CELL = 64;
/** How far a node's drawing reaches past its box: ports sit on the edges, and edges are stroked. */
const REACH = PORT_RADIUS + 2;

/**
 * Splits `nodes` (in scene order, later on top) into runs in which no two
 * nodes' drawings overlap. The drawer paints each run layer by layer (bodies,
 * flags, ports, text) for speed, and the runs one after another, so a node
 * still lies over the nodes before it. With nothing overlapping, all nodes
 * are one run.
 */
export function drawRuns(nodes: readonly SceneNode[]): SceneNode[][] {
  const runs: SceneNode[][] = [];
  let run: SceneNode[] = [];
  let cells = new Map<string, Rect[]>();
  for (const node of nodes) {
    const reach = reachOf(node.box);
    const keys = cellKeys(reach);
    if (overlapsAny(cells, keys, reach)) {
      runs.push(run);
      run = [];
      cells = new Map();
    }
    run.push(node);
    for (const key of keys) {
      const list = cells.get(key);
      if (list === undefined) cells.set(key, [reach]);
      else list.push(reach);
    }
  }
  if (run.length > 0) runs.push(run);
  return runs;
}

function reachOf(box: Rect): Rect {
  return { x: box.x - REACH, y: box.y - REACH, width: box.width + 2 * REACH, height: box.height + 2 * REACH };
}

function overlapsAny(cells: ReadonlyMap<string, readonly Rect[]>, keys: readonly string[], reach: Rect): boolean {
  for (const key of keys) {
    for (const other of cells.get(key) ?? []) {
      if (rectsMeet(other, reach)) return true;
    }
  }
  return false;
}

function cellKeys(rect: Rect): string[] {
  const keys: string[] = [];
  const left = Math.floor(rect.x / CELL);
  const right = Math.floor((rect.x + rect.width) / CELL);
  const top = Math.floor(rect.y / CELL);
  const bottom = Math.floor((rect.y + rect.height) / CELL);
  for (let column = left; column <= right; column++) {
    for (let row = top; row <= bottom; row++) keys.push(`${column},${row}`);
  }
  return keys;
}

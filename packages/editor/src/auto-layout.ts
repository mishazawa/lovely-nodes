import { parentOf, type Graph, type Path } from "@lovely-nodes/core";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import type { Layout } from "./layout.js";

/** Horizontal gap between boxes in one layer, and vertical distance between layers. */
export const LAYOUT_GAP_X = 40;
export const LAYOUT_LAYER_HEIGHT = NODE_HEIGHT + 50;

/**
 * Places every node of `network` that has no position yet, layered top to
 * bottom in topological order: a node sits one layer below its deepest
 * upstream node. Positioned nodes are never moved. When some nodes already have
 * positions, the new ones go to the right of them so nothing overlaps.
 */
export function autoLayout(graph: Graph, layout: Layout, network: Path): Layout {
  const paths = nodesIn(graph, network);
  const missing = paths.filter((path) => layout[path] === undefined);
  if (missing.length === 0) return layout;

  const layers = layerNodes(graph, paths);
  const placed = positionLayers(graph, layers);
  const block: Point[] = [];
  for (const path of missing) {
    const position = placed.get(path);
    if (position !== undefined) block.push(position);
  }
  const offset = offsetPastExisting(layout, paths, block);

  const result: Record<Path, Point> = { ...layout };
  for (const path of missing) {
    const position = placed.get(path);
    if (position === undefined) continue;
    result[path] = { x: position.x + offset.x, y: position.y + offset.y };
  }
  return result;
}

/**
 * `autoLayout` over every network of `graph` that has a node with no position,
 * so every node has one after. Returns `layout` itself when none is missing.
 */
export function layoutEveryNetwork(graph: Graph, layout: Layout): Layout {
  const networks = new Set<Path>();
  for (const path of Object.keys(graph.nodes)) {
    if (layout[path] === undefined) networks.add(parentOf(path));
  }
  let next = layout;
  for (const network of [...networks].sort()) next = autoLayout(graph, next, network);
  return next;
}

/**
 * Houdini's L: lays `paths` out afresh in layers, as `autoLayout` places new
 * nodes, with the top-left corner of the laid-out block where the top-left
 * corner of their old positions was, so they stay in view. Wires to nodes
 * outside `paths` are ignored. Paths that are not nodes of `graph` or have no
 * position are left out. Returns only the positions that change (empty when
 * the nodes already sit so).
 */
export function arrangeNodes(graph: Graph, layout: Layout, paths: readonly Path[]): Layout {
  const arranged: Path[] = [];
  for (const path of paths) {
    if (graph.nodes[path] !== undefined && layout[path] !== undefined) arranged.push(path);
  }
  arranged.sort();
  const placed = positionLayers(graph, layerNodes(graph, arranged));

  const oldCorner = cornerOf(arranged.map((path) => layout[path]));
  const newCorner = cornerOf(arranged.map((path) => placed.get(path)));
  const result: Record<Path, Point> = {};
  for (const path of arranged) {
    const position = placed.get(path);
    const before = layout[path];
    if (position === undefined || before === undefined) continue;
    const after = { x: position.x - newCorner.x + oldCorner.x, y: position.y - newCorner.y + oldCorner.y };
    if (after.x !== before.x || after.y !== before.y) result[path] = after;
  }
  return result;
}

/** The smallest x and the smallest y of `points` (undefined ones skipped); the origin for none. */
function cornerOf(points: readonly (Point | undefined)[]): Point {
  let x = Number.POSITIVE_INFINITY;
  let y = Number.POSITIVE_INFINITY;
  for (const point of points) {
    if (point === undefined) continue;
    x = Math.min(x, point.x);
    y = Math.min(y, point.y);
  }
  return x === Number.POSITIVE_INFINITY ? { x: 0, y: 0 } : { x, y };
}

/** Paths of the nodes directly inside `network`, sorted. */
export function nodesIn(graph: Graph, network: Path): Path[] {
  const paths: Path[] = [];
  for (const path of Object.keys(graph.nodes)) {
    if (parentOf(path) === network) paths.push(path);
  }
  return paths.sort();
}

/**
 * Groups nodes into layers by longest path from a source. Wires that leave the
 * set are ignored. A loop (possible only in a hand-written file) is cut where
 * the walk first meets it.
 */
export function layerNodes(graph: Graph, paths: readonly Path[]): Path[][] {
  const upstream = upstreamWithin(graph, paths);

  const depth = new Map<Path, number>();
  const visiting = new Set<Path>();
  function depthOf(path: Path): number {
    const known = depth.get(path);
    if (known !== undefined) return known;
    if (visiting.has(path)) return -1;
    visiting.add(path);
    let deepest = -1;
    for (const source of upstream.get(path) ?? []) deepest = Math.max(deepest, depthOf(source));
    visiting.delete(path);
    depth.set(path, deepest + 1);
    return deepest + 1;
  }

  const layers: Path[][] = [];
  for (const path of paths) {
    const d = depthOf(path);
    while (layers.length <= d) layers.push([]);
    layers[d]?.push(path);
  }
  return orderLayers(layers, upstream);
}

/** For each of `paths`, the nodes of `paths` wired into it (one entry per wire). */
function upstreamWithin(graph: Graph, paths: readonly Path[]): Map<Path, Path[]> {
  const inSet = new Set(paths);
  const upstream = new Map<Path, Path[]>();
  for (const path of paths) upstream.set(path, []);
  for (const wire of graph.wires) {
    if (inSet.has(wire.from.node) && inSet.has(wire.to.node)) upstream.get(wire.to.node)?.push(wire.from.node);
  }
  return upstream;
}

/**
 * Orders each layer by the mean column of its upstream nodes in the layer above
 * (ties by path), which keeps chains straight and reduces crossings.
 */
function orderLayers(layers: Path[][], upstream: ReadonlyMap<Path, readonly Path[]>): Path[][] {
  const column = new Map<Path, number>();
  const ordered: Path[][] = [];
  for (const layer of layers) {
    const keyed = layer.map((path) => ({ path, key: meanColumn(upstream.get(path) ?? [], column) }));
    keyed.sort((a, b) => a.key - b.key || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const paths = keyed.map((entry) => entry.path);
    paths.forEach((path, index) => column.set(path, index - (paths.length - 1) / 2));
    ordered.push(paths);
  }
  return ordered;
}

function meanColumn(sources: readonly Path[], column: ReadonlyMap<Path, number>): number {
  let sum = 0;
  let count = 0;
  for (const source of sources) {
    const value = column.get(source);
    if (value === undefined) continue;
    sum += value;
    count += 1;
  }
  return count === 0 ? Number.POSITIVE_INFINITY : sum / count;
}

/**
 * Rows top to bottom, the top one at y = 0 and centred on x = 0. Below it, each
 * node wants the mean x of its upstream nodes, so a chain stays straight; the
 * row keeps its order with at least one node width and a gap between
 * neighbours, and is then shifted so that on average its nodes sit where they
 * wanted (a lone node exactly so).
 */
function positionLayers(graph: Graph, layers: readonly (readonly Path[])[]): Map<Path, Point> {
  const step = NODE_WIDTH + LAYOUT_GAP_X;
  const upstream = upstreamWithin(graph, layers.flat());
  const positions = new Map<Path, Point>();
  layers.forEach((layer, depth) => {
    const y = depth * LAYOUT_LAYER_HEIGHT;
    const wanted = layer.map((path, index) => {
      const above = meanX(upstream.get(path) ?? [], positions);
      return above ?? (index - (layer.length - 1) / 2) * step - NODE_WIDTH / 2;
    });
    const xs: number[] = [];
    for (let index = 0; index < layer.length; index++) {
      const want = wanted[index] ?? 0;
      const previous = xs[index - 1];
      xs.push(previous === undefined ? want : Math.max(want, previous + step));
    }
    let drift = 0;
    for (let index = 0; index < xs.length; index++) drift += (xs[index] ?? 0) - (wanted[index] ?? 0);
    const shift = xs.length === 0 ? 0 : drift / xs.length;
    layer.forEach((path, index) => positions.set(path, { x: (xs[index] ?? 0) - shift, y }));
  });
  return positions;
}

/** The mean x of the placed nodes among `paths`, or null when none is placed. */
function meanX(paths: readonly Path[], positions: ReadonlyMap<Path, Point>): number | null {
  let sum = 0;
  let count = 0;
  for (const path of paths) {
    const position = positions.get(path);
    if (position === undefined) continue;
    sum += position.x;
    count += 1;
  }
  return count === 0 ? null : sum / count;
}

/**
 * Shift for the auto-placed block: none when nothing in the network has a
 * position yet, otherwise enough to start the block right of the positioned
 * nodes, top-aligned with them.
 */
function offsetPastExisting(layout: Layout, paths: readonly Path[], block: readonly Point[]): Point {
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  for (const path of paths) {
    const position = layout[path];
    if (position === undefined) continue;
    maxX = Math.max(maxX, position.x + NODE_WIDTH);
    minY = Math.min(minY, position.y);
  }
  if (maxX === Number.NEGATIVE_INFINITY) return { x: 0, y: 0 };

  let blockMinX = Number.POSITIVE_INFINITY;
  let blockMinY = Number.POSITIVE_INFINITY;
  for (const point of block) {
    blockMinX = Math.min(blockMinX, point.x);
    blockMinY = Math.min(blockMinY, point.y);
  }
  return { x: maxX + LAYOUT_GAP_X * 2 - blockMinX, y: minY - blockMinY };
}

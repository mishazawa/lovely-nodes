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
  const placed = positionLayers(layers);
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
  const inSet = new Set(paths);
  const upstream = new Map<Path, Path[]>();
  for (const path of paths) upstream.set(path, []);
  for (const wire of graph.wires) {
    if (inSet.has(wire.from.node) && inSet.has(wire.to.node)) upstream.get(wire.to.node)?.push(wire.from.node);
  }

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

/** Each layer is a centred row; the top layer is at y = 0, centred on x = 0. */
function positionLayers(layers: readonly (readonly Path[])[]): Map<Path, Point> {
  const step = NODE_WIDTH + LAYOUT_GAP_X;
  const positions = new Map<Path, Point>();
  layers.forEach((layer, depth) => {
    layer.forEach((path, index) => {
      const centre = (index - (layer.length - 1) / 2) * step;
      positions.set(path, { x: centre - NODE_WIDTH / 2, y: depth * LAYOUT_LAYER_HEIGHT });
    });
  });
  return positions;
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

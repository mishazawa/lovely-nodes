import { isValidName, loadGraph, parentOf, ROOT, saveGraph, type Graph, type GraphNode, type NodeTypeRegistry, type Path, type Wire } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";

/**
 * What the clipboard holds (docs/editor/selection.md "Copy and paste"): copied nodes as a
 * graph whose root `/` stands for the network they were copied from, so
 * `/blur1` is a node copied from that network and `/sub1/in1` a node inside a
 * copied subnet; plus their positions, keyed the same way. Top-level positions
 * are shifted so their bounding box starts at 0,0; positions inside subnets are
 * kept as they were.
 *
 * Expressions are kept as written in `network`, the absolute path of the network
 * copied from, so their parm references still resolve there; `pasteFragment`
 * rewrites them from it (ADR 0023). A fragment written by hand may leave
 * `network` out: its expressions are then read as if written in the network
 * pasted into.
 */
export type Fragment = {
  readonly graph: Graph;
  readonly positions: Layout;
  readonly network?: Path;
};

/**
 * The fragment for `paths` (nodes of `network`; others are ignored): those nodes
 * with their parms and flags, every descendant of a copied subnet, and only the
 * wires whose both ends were copied. Null when none of `paths` is in `network`.
 */
export function copyFragment(graph: Graph, layout: Layout, network: Path, paths: readonly Path[]): Fragment | null {
  const tops = paths.filter((path) => graph.nodes[path] !== undefined && parentOf(path) === network);
  if (tops.length === 0) return null;

  const copied = new Set<Path>();
  for (const path of Object.keys(graph.nodes)) {
    if (tops.some((top) => path === top || path.startsWith(`${top}/`))) copied.add(path);
  }

  const nodes: Record<Path, GraphNode> = {};
  for (const path of copied) {
    const node = graph.nodes[path];
    if (node !== undefined) nodes[relativePath(network, path)] = node;
  }
  const wires: Wire[] = [];
  for (const wire of graph.wires) {
    if (!copied.has(wire.from.node) || !copied.has(wire.to.node)) continue;
    wires.push({
      from: { node: relativePath(network, wire.from.node), output: wire.from.output },
      to: { node: relativePath(network, wire.to.node), input: wire.to.input },
    });
  }

  const positions: Record<Path, Point> = {};
  for (const path of copied) {
    const position = layout[path];
    if (position !== undefined) positions[relativePath(network, path)] = position;
  }
  return { graph: { nodes, wires }, positions: rebaseTopLevel(positions), network };
}

/**
 * The clipboard text of a fragment: a format v1 document (`saveGraph` of the
 * fragment's graph, so it is deterministic) with two extra keys, `positions`
 * (sorted by path) and `network` when known. Any format v1 loader reads it as
 * a graph.
 */
export function fragmentText(fragment: Fragment): string {
  const positions: Record<Path, Point> = {};
  for (const path of Object.keys(fragment.positions).sort()) {
    const position = fragment.positions[path];
    if (position !== undefined) positions[path] = { x: position.x, y: position.y };
  }
  const network = fragment.network === undefined ? {} : { network: fragment.network };
  return JSON.stringify({ ...saveGraph(fragment.graph), positions, ...network }, null, 2);
}

/**
 * Reads clipboard text back into a fragment, or null when it is not one: not
 * JSON, not a format v1 document `loadGraph` accepts, or without nodes. A
 * document written by hand or by an agent needs no `positions`; malformed
 * position entries are left out (the editor lays those nodes out itself), and
 * so is a `network` that is not an absolute node path.
 */
export function parseFragment(text: string, types: NodeTypeRegistry): Fragment | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const loaded = loadGraph(value, types);
  if (!loaded.ok || Object.keys(loaded.graph.nodes).length === 0) return null;
  const positions = readPositions(isRecord(value) ? value["positions"] : undefined, loaded.graph);
  const network = isRecord(value) ? value["network"] : undefined;
  return isNetworkPath(network) ? { graph: loaded.graph, positions, network } : { graph: loaded.graph, positions };
}

/** `/net/blur1` copied from `/net` → `/blur1`. */
function relativePath(network: Path, path: Path): Path {
  return network === ROOT ? path : path.slice(network.length);
}

/** Top-level positions shifted so their bounding box starts at 0,0. */
function rebaseTopLevel(positions: Readonly<Record<Path, Point>>): Layout {
  const corner = topLevelCorner(positions);
  if (corner === null) return positions;
  const rebased: Record<Path, Point> = {};
  for (const [path, position] of Object.entries(positions)) {
    rebased[path] = parentOf(path) === ROOT ? { x: position.x - corner.x, y: position.y - corner.y } : position;
  }
  return rebased;
}

/** The top-left corner of the top-level positions' bounding box, or null when there are none. */
export function topLevelCorner(positions: Layout): Point | null {
  let x = Number.POSITIVE_INFINITY;
  let y = Number.POSITIVE_INFINITY;
  for (const [path, position] of Object.entries(positions)) {
    if (parentOf(path) !== ROOT) continue;
    x = Math.min(x, position.x);
    y = Math.min(y, position.y);
  }
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function readPositions(value: unknown, graph: Graph): Layout {
  const positions: Record<Path, Point> = {};
  if (!isRecord(value)) return positions;
  for (const [path, raw] of Object.entries(value)) {
    if (graph.nodes[path] === undefined || !isRecord(raw)) continue;
    const x = raw["x"];
    const y = raw["y"];
    if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) positions[path] = { x, y };
  }
  return positions;
}

/** `/` or `/name/name…` with valid node names. */
function isNetworkPath(value: unknown): value is Path {
  if (value === ROOT) return true;
  if (typeof value !== "string" || !value.startsWith("/")) return false;
  return value.slice(1).split("/").every(isValidName);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

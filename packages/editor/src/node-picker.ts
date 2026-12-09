import { ROOT, nameOf, nodePathBetween, parentOf, type Graph, type NodeTypeRef, type Path } from "@lovely-nodes/core";
import type { Drag } from "./gesture.js";

/** One row of the node picker (ADR 0038): a node of the graph, in tree order. */
export type NodePickerRow = {
  readonly path: Path;
  readonly name: string;
  /** 0 for a node of the root network, 1 inside a subnet of it, … */
  readonly depth: number;
  /** False for a node shown only as the way to ones that fit (its type is filtered out, or the search misses it). */
  readonly pickable: boolean;
  /** The node the parm names now. */
  readonly current: boolean;
};

/**
 * Whether a node of type `ref` fits the `nodeTypes` filter entry `pattern`
 * (ADR 0038): a full reference (`ffmpeg::block_end::v1`) fits only itself; one
 * without its version (`ffmpeg::block_end`) fits every version.
 */
export function nodeTypeMatches(ref: NodeTypeRef, pattern: string): boolean {
  if (ref === pattern) return true;
  return ref.startsWith(`${pattern}::v`) && /^\d+$/.test(ref.slice(pattern.length + 3));
}

/**
 * The picker's rows for a `node` parm: every node of the graph in tree order
 * (a subnet, then its children; siblings by name). A node is pickable when its
 * type fits `nodeTypes` (any type without a filter) and its path holds `query`
 * (ignoring case; every node for an empty query); a node that is not is listed
 * only when a pickable one is inside it, so the tree leads there. `current` is
 * the absolute path the parm names now, null for none.
 */
export function nodePickerRows(
  graph: Graph,
  options: { readonly nodeTypes?: readonly string[] | undefined; readonly query: string; readonly current: Path | null },
): NodePickerRow[] {
  const paths = Object.keys(graph.nodes).sort();
  const query = options.query.trim().toLowerCase();
  const pickable = new Set<Path>();
  for (const path of paths) {
    const node = graph.nodes[path];
    if (node === undefined) continue;
    const typeFits = options.nodeTypes === undefined || options.nodeTypes.some((pattern) => nodeTypeMatches(node.type, pattern));
    if (typeFits && (query === "" || path.toLowerCase().includes(query))) pickable.add(path);
  }
  const shown = new Set<Path>(pickable);
  for (const path of pickable) {
    for (let parent = parentOf(path); parent !== ROOT; parent = parentOf(parent)) shown.add(parent);
  }
  const rows: NodePickerRow[] = [];
  for (const path of paths) {
    if (!shown.has(path)) continue;
    rows.push({ path, name: nameOf(path), depth: path.split("/").length - 2, pickable: pickable.has(path), current: path === options.current });
  }
  return rows;
}

/** The text a pick of `target` writes into the `node` parm of `holder`: the shortest relative path (`nodePathBetween`). */
export function pickedNodePath(holder: Path, target: Path): string {
  return nodePathBetween(holder, target);
}

/**
 * The node a drag from the network view drops onto a `node` parm's field
 * (ADR 0038): the current node when it is among the dragged ones, else the
 * first of them; null for any other drag.
 */
export function droppedNodePath(drag: Drag | null, current: Path | null): Path | null {
  if (drag === null || drag.kind !== "nodes" || drag.paths.length === 0) return null;
  if (current !== null && drag.paths.includes(current)) return current;
  return drag.paths[0] ?? null;
}

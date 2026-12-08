import { nameOf, parentOf, type Graph, type NodeTypeRegistry, type Path, type Wire } from "@lovely-nodes/core";
import { hasInsertablePorts } from "./drop-onto-wire.js";
import { copyFragment } from "./fragment.js";
import type { Point } from "./geometry.js";
import type { GestureContext, GestureResult, GestureState } from "./gesture.js";
import { hitTest } from "./hit-test.js";
import type { Layout } from "./layout.js";
import { pasteFragment } from "./paste-fragment.js";
import { isSelected } from "./selection.js";

/**
 * Alt+press at `point` (network space): when it lands on a node body, copies
 * the selection (or only that node, when it is not selected) and pastes the
 * copy right on top of the originals, selected and grabbed for dragging. The
 * copy keeps the wires into it from nodes that are not copied. The
 * view dispatches the transaction and records the drag that follows into the
 * same history entry. Null when the press is not on a node: the press is then
 * an ordinary one.
 */
export function duplicateDrag(
  state: GestureState,
  context: GestureContext,
  types: NodeTypeRegistry,
  network: Path,
  point: Point,
): GestureResult | null {
  const hit = hitTest(context.scene, point);
  if (hit === null || (hit.kind !== "node" && hit.kind !== "multi-input")) return null;
  const paths = isSelected(state.selection, hit.path) ? state.selection.nodes : [hit.path];

  const fragment = copyFragment(context.graph, context.layout, network, paths);
  if (fragment === null) return null;
  // The copy lands exactly on the originals: the same corner as theirs.
  const corner = cornerOf(positionsOf(context.layout, paths)) ?? point;
  const inputsFrom = inputsFromOutside(context.graph, network, paths);
  const pasted = pasteFragment({ graph: context.graph, types, fragment, network, layout: context.layout, corner, inputsFrom });
  if (pasted === null) return null;

  const drag = {
    kind: "nodes" as const,
    paths: pasted.paths,
    origin: point,
    start: positionsOf(pasted.layout, pasted.paths),
    clickSelects: null,
    moved: false,
    // A copy of one node has no wire out, so it may be dropped into a wire like any such node.
    insertable: pasted.paths.length === 1 && paths.length === 1 && paths[0] !== undefined && hasInsertablePorts(context.graph, types, paths[0]),
    insert: null,
  };
  return { state: { selection: pasted.selection, drag }, layout: pasted.layout, transaction: pasted.transaction };
}

/**
 * The wires into the copied nodes from nodes not copied, `to` in the
 * fragment's paths: the copy keeps them, as in Houdini.
 */
function inputsFromOutside(graph: Graph, network: Path, paths: readonly Path[]): Wire[] {
  const copied = new Set(paths.filter((path) => parentOf(path) === network));
  const inside = (path: Path): boolean => [...copied].some((top) => path === top || path.startsWith(`${top}/`));
  const wires: Wire[] = [];
  for (const wire of graph.wires) {
    if (!copied.has(wire.to.node) || inside(wire.from.node)) continue;
    wires.push({ from: wire.from, to: { node: `/${nameOf(wire.to.node)}`, input: wire.to.input } });
  }
  return wires;
}

function positionsOf(layout: Layout, paths: readonly Path[]): Layout {
  const positions: Record<Path, Point> = {};
  for (const path of paths) {
    const position = layout[path];
    if (position !== undefined) positions[path] = position;
  }
  return positions;
}

/** The top-left corner of the positions' bounding box, or null when there are none. */
function cornerOf(positions: Layout): Point | null {
  const all = Object.values(positions);
  if (all.length === 0) return null;
  let x = Number.POSITIVE_INFINITY;
  let y = Number.POSITIVE_INFINITY;
  for (const position of all) {
    x = Math.min(x, position.x);
    y = Math.min(y, position.y);
  }
  return { x, y };
}

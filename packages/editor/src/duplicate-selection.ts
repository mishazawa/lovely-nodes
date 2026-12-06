import type { Graph, NodeTypeRegistry, Path } from "@lovely-nodes/core";
import { copyFragment } from "./fragment.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { pasteFragment, type PasteResult } from "./paste-fragment.js";

/** How far a duplicate lands from its originals, down and to the right. */
export const DUPLICATE_OFFSET: Point = { x: 30, y: 30 };

export type DuplicateSelectionInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** The current network; only selected nodes in it are duplicated. */
  readonly network: Path;
  readonly layout: Layout;
  readonly paths: readonly Path[];
};

/**
 * The context menu's Duplicate: copies `paths` and pastes the copy as one
 * transaction (`copyFragment` + `pasteFragment`, as Alt+drag does), its
 * corner `DUPLICATE_OFFSET` from the originals' corner. The copy becomes the
 * selection. Null when nothing can be copied or pasted.
 */
export function duplicateSelection(input: DuplicateSelectionInput): PasteResult | null {
  const { graph, types, network, layout, paths } = input;
  const fragment = copyFragment(graph, layout, network, paths);
  if (fragment === null) return null;
  const corner = cornerOf(layout, paths) ?? { x: 0, y: 0 };
  return pasteFragment({
    graph,
    types,
    fragment,
    network,
    layout,
    corner: { x: corner.x + DUPLICATE_OFFSET.x, y: corner.y + DUPLICATE_OFFSET.y },
  });
}

/** The top-left corner of the positions of `paths`, or null when none has one. */
function cornerOf(layout: Layout, paths: readonly Path[]): Point | null {
  let x = Number.POSITIVE_INFINITY;
  let y = Number.POSITIVE_INFINITY;
  for (const path of paths) {
    const position = layout[path];
    if (position === undefined) continue;
    x = Math.min(x, position.x);
    y = Math.min(y, position.y);
  }
  return Number.isFinite(x) ? { x, y } : null;
}

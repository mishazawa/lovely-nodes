import type { Graph, NodeShape, Path, StoreEvent } from "@lovely-nodes/core";

/**
 * How the user has made one node look (ADR 0033, ADR 0034): editor data keyed
 * by path, outside the graph, saved in the scene file. A field left out means
 * the node type's default (`NodeType.colour`, `NodeType.shape`), else the
 * editor's own.
 */
export type NodeAppearance = {
  /** A CSS colour the box is filled with, e.g. `#8b4545`. */
  readonly colour?: string;
  /** The outline the box is drawn with. */
  readonly shape?: NodeShape;
};

/** The fields of an appearance, each set or cleared on its own. */
export type AppearanceField = keyof NodeAppearance;

/** Every node's appearance by path; a node without an entry looks as its type says. */
export type Appearances = Readonly<Record<Path, NodeAppearance>>;

/**
 * The editor's node colours (ADR 0033): muted tones that keep the white name
 * and the flag strips readable on a dark network. The palette under C and in
 * the node menu offers these unless the host passes its own (`nodeColours`).
 */
export const NODE_COLOURS: readonly string[] = [
  "#7a3b3b",
  "#8a5a2b",
  "#857134",
  "#4f6e34",
  "#2f6b55",
  "#2d6670",
  "#35587f",
  "#4a4a86",
  "#6a4384",
  "#7d3d6a",
  "#5c5c5c",
  "#a3a3a3",
];

/**
 * Keeps appearances in step with core's events: a rename re-keys the node and
 * its descendants; a delete drops the entry (the history entry of the delete
 * records it, so undo puts it back), so a new node that takes the path later
 * starts plain.
 */
export function followAppearanceEvents(appearances: Appearances, events: readonly StoreEvent[]): Appearances {
  let next = appearances;
  for (const event of events) {
    if (event.type === "node:renamed") {
      const moved: Record<Path, NodeAppearance> = {};
      let result: Record<Path, NodeAppearance> | null = null;
      for (const { from, to } of event.renames) {
        const appearance = next[from];
        if (appearance === undefined) continue;
        result ??= { ...next };
        delete result[from];
        moved[to] = appearance;
      }
      if (result !== null) next = { ...result, ...moved };
    } else if (event.type === "node:deleted" && next[event.path] !== undefined) {
      const result = { ...next };
      delete result[event.path];
      next = result;
    }
  }
  return next;
}

/** `appearances` without the entries of nodes `graph` lacks; itself when none is dropped. */
export function fitAppearances(appearances: Appearances, graph: Graph): Appearances {
  let next: Record<Path, NodeAppearance> | null = null;
  for (const path of Object.keys(appearances)) {
    if (graph.nodes[path] !== undefined) continue;
    next ??= { ...appearances };
    delete next[path];
  }
  return next ?? appearances;
}

/**
 * `appearances` with the colour of every node in `paths` set to `colour`, or
 * cleared (back to the type's default) for null. Itself when nothing changes.
 */
export function withColour(appearances: Appearances, paths: readonly Path[], colour: string | null): Appearances {
  return withField(appearances, paths, "colour", colour);
}

/** `appearances` with the shape of every node in `paths` set to `shape`, or cleared for null. Itself when nothing changes. */
export function withShape(appearances: Appearances, paths: readonly Path[], shape: NodeShape | null): Appearances {
  return withField(appearances, paths, "shape", shape);
}

function withField<F extends AppearanceField>(
  appearances: Appearances,
  paths: readonly Path[],
  field: F,
  value: NonNullable<NodeAppearance[F]> | null,
): Appearances {
  let next: Record<Path, NodeAppearance> | null = null;
  for (const path of paths) {
    const current = appearances[path] ?? {};
    if ((current[field] ?? null) === value) continue;
    next ??= { ...appearances };
    const updated: Record<string, unknown> = { ...current };
    if (value === null) delete updated[field];
    else updated[field] = value;
    if (Object.keys(updated).length === 0) delete next[path];
    else next[path] = updated as NodeAppearance;
  }
  return next ?? appearances;
}

/** The colour of its own every node at `paths` has, when they all have the same; null otherwise (or for none). */
export function sharedColour(appearances: Appearances, paths: readonly Path[]): string | null {
  return sharedField(appearances, paths, "colour");
}

/** The shape of its own every node at `paths` has, when they all have the same; null otherwise (or for none). */
export function sharedShape(appearances: Appearances, paths: readonly Path[]): NodeShape | null {
  return sharedField(appearances, paths, "shape");
}

function sharedField<F extends AppearanceField>(appearances: Appearances, paths: readonly Path[], field: F): NonNullable<NodeAppearance[F]> | null {
  let shared: NonNullable<NodeAppearance[F]> | null = null;
  for (const [index, path] of paths.entries()) {
    const value = appearances[path]?.[field] ?? null;
    if (value === null || (index > 0 && value !== shared)) return null;
    shared = value;
  }
  return shared;
}

/** The paths whose appearance differs between two states (entries compared by identity: edits make new ones), sorted. */
export function changedAppearances(before: Appearances, after: Appearances): Path[] {
  if (before === after) return [];
  const changed: Path[] = [];
  for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[path] !== after[path]) changed.push(path);
  }
  return changed.sort();
}

/** What a history entry holds of appearances: per path, the entry or null for "none". */
export type AppearancePatch = Readonly<Record<Path, NodeAppearance | null>>;

export type AppearanceChange = { readonly before: AppearancePatch; readonly after: AppearancePatch };

/** The appearances of `paths` on both sides, or null when `paths` is empty. */
export function appearanceChange(before: Appearances, after: Appearances, paths: readonly Path[]): AppearanceChange | null {
  if (paths.length === 0) return null;
  const from: Record<Path, NodeAppearance | null> = {};
  const to: Record<Path, NodeAppearance | null> = {};
  for (const path of paths) {
    from[path] = before[path] ?? null;
    to[path] = after[path] ?? null;
  }
  return { before: from, after: to };
}

/** `appearances` with `patch` put back (null removes an entry), only for nodes `graph` has; itself when nothing changes. */
export function putBackAppearances(appearances: Appearances, patch: AppearancePatch, graph: Graph): Appearances {
  let next: Record<Path, NodeAppearance> | null = null;
  for (const [path, appearance] of Object.entries(patch)) {
    if (graph.nodes[path] === undefined) continue;
    if ((appearances[path] ?? null) === appearance) continue;
    next ??= { ...appearances };
    if (appearance === null) delete next[path];
    else next[path] = appearance;
  }
  return next ?? appearances;
}

/** `followed` with the entries a step changed from `before` to `stepped` laid over it, by path. */
export function overlayAppearances(followed: Appearances, before: Appearances, stepped: Appearances): Appearances {
  if (stepped === before) return followed;
  let next: Record<Path, NodeAppearance> | null = null;
  for (const path of changedAppearances(before, stepped)) {
    next ??= { ...followed };
    const appearance = stepped[path];
    if (appearance === undefined) delete next[path];
    else next[path] = appearance;
  }
  return next ?? followed;
}

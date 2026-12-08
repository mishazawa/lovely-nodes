import type { InputRef, OutputRef, Path } from "@lovely-nodes/core";
import type { NetworkBoxesAndNotes, NetworkItemRef } from "./boxes-notes.js";
import type { EditorState, Overlay, TextEditorTarget } from "./editor-state.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { changedAppearances } from "./node-appearance.js";
import type { ViewTransform } from "./navigation.js";
import type { Selection } from "./scene.js";

/**
 * What changed in the editor state, past tense, beside core's events in one
 * notification (ADR 0019). All but `history:changed` and `problems:changed`
 * come from comparing two states (`diffEditorStates`); the editor store adds
 * those two itself.
 */
export type EditorEvent =
  /** Nodes moved, got or lost a position. */
  | { readonly type: "layout:changed"; readonly paths: readonly Path[] }
  /** Boxes, notes or memberships changed in these networks. */
  | { readonly type: "boxes:changed"; readonly networks: readonly Path[] }
  /** Nodes got, changed or lost a colour of their own (ADR 0033). */
  | { readonly type: "appearance:changed"; readonly paths: readonly Path[] }
  /** Another network became current. */
  | { readonly type: "network:changed"; readonly network: Path }
  /** The view of the current network was panned or zoomed. */
  | { readonly type: "view:changed" }
  /** The selected nodes, wire, box or note changed. */
  | { readonly type: "selection:changed" }
  /** A menu or in-place editor opened or closed. */
  | { readonly type: "overlay:changed" }
  /** Whether undo or redo is possible changed. */
  | { readonly type: "history:changed" }
  /** The host supplied another list of problems (`editorStore.setProblems`, ADR 0024). */
  | { readonly type: "problems:changed" };

export type EditorDiff = {
  /** Paths that moved, got or lost a position, sorted. */
  readonly positions: readonly Path[];
  /** Networks whose boxes, notes or memberships changed, sorted. */
  readonly networks: readonly Path[];
  /** Paths whose appearance (colour) changed, sorted. */
  readonly appearance: readonly Path[];
  readonly events: readonly EditorEvent[];
};

/**
 * Compares two editor states. Parts that are the same object are skipped
 * without looking inside, so a change costs what it touched.
 */
export function diffEditorStates(before: EditorState, after: EditorState): EditorDiff {
  const positions = changedPositions(before.layout, after.layout);
  const networks = changedNetworks(before.boxes, after.boxes);
  const appearance = changedAppearances(before.appearance, after.appearance);
  const events: EditorEvent[] = [];
  if (positions.length > 0) events.push({ type: "layout:changed", paths: positions });
  if (networks.length > 0) events.push({ type: "boxes:changed", networks });
  if (appearance.length > 0) events.push({ type: "appearance:changed", paths: appearance });
  const network = after.navigation.network;
  if (network !== before.navigation.network) {
    events.push({ type: "network:changed", network });
  } else if (!sameTransform(before.navigation.views[network], after.navigation.views[network])) {
    events.push({ type: "view:changed" });
  }
  if (!sameSelection(before.selection, after.selection) || !sameItemRef(before.selectedItem, after.selectedItem)) {
    events.push({ type: "selection:changed" });
  }
  if (!sameOverlay(before.overlay, after.overlay)) events.push({ type: "overlay:changed" });
  return { positions, networks, appearance, events };
}

function changedPositions(before: Layout, after: Layout): Path[] {
  if (before === after) return [];
  const changed: Path[] = [];
  for (const [path, position] of Object.entries(after)) {
    const previous = before[path];
    if (previous === undefined || previous.x !== position.x || previous.y !== position.y) changed.push(path);
  }
  for (const path of Object.keys(before)) {
    if (after[path] === undefined) changed.push(path);
  }
  return changed.sort();
}

function changedNetworks(
  before: Readonly<Record<Path, NetworkBoxesAndNotes>>,
  after: Readonly<Record<Path, NetworkBoxesAndNotes>>,
): Path[] {
  if (before === after) return [];
  const changed: Path[] = [];
  for (const network of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!sameNetworkItems(before[network], after[network])) changed.push(network);
  }
  return changed.sort();
}

function sameNetworkItems(a: NetworkBoxesAndNotes | undefined, b: NetworkBoxesAndNotes | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return sameEntries(a.boxes, b.boxes) && sameEntries(a.notes, b.notes) && sameEntries(a.members, b.members);
}

/** Same keys with the same values (objects compared by identity: edits make new ones). */
function sameEntries(a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function sameTransform(a: ViewTransform | undefined, b: ViewTransform | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return a.x === b.x && a.y === b.y && a.scale === b.scale;
}

function sameSelection(a: Selection, b: Selection): boolean {
  if (a === b) return true;
  if (a.current !== b.current || !sameInputRef(a.wire, b.wire) || a.nodes.length !== b.nodes.length) return false;
  for (let index = 0; index < a.nodes.length; index++) {
    if (a.nodes[index] !== b.nodes[index]) return false;
  }
  return true;
}

function sameInputRef(a: InputRef | null, b: InputRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.node === b.node && a.input === b.input;
}

function sameOutputRef(a: OutputRef | null, b: OutputRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.node === b.node && a.output === b.output;
}

function sameItemRef(a: NetworkItemRef | null, b: NetworkItemRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.type === b.type && a.id === b.id;
}

function sameOverlay(a: Overlay | null, b: Overlay | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.type === "tab-menu" && b.type === "tab-menu") return samePoint(a.at, b.at) && sameOutputRef(a.from ?? null, b.from ?? null);
  if (a.type === "node-menu" && b.type === "node-menu") return a.path === b.path && samePoint(a.at, b.at);
  if (a.type === "text-editor" && b.type === "text-editor") return sameTextTarget(a.target, b.target);
  if (a.type === "colour-palette" && b.type === "colour-palette") return samePoint(a.at, b.at);
  if (a.type === "shape-palette" && b.type === "shape-palette") return samePoint(a.at, b.at);
  return false;
}

function sameTextTarget(a: TextEditorTarget, b: TextEditorTarget): boolean {
  if (a.type === "node-name" || b.type === "node-name") {
    return a.type === "node-name" && b.type === "node-name" && a.path === b.path;
  }
  return sameItemRef(a, b);
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

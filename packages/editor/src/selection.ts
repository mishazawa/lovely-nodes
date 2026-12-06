import { portsOf, type Graph, type InputRef, type NodeTypeRegistry, type Path, type StoreEvent } from "@lovely-nodes/core";
import { EMPTY_SELECTION, type Selection } from "./scene.js";

/** Only `path`, which becomes the current node. */
export function selectNode(path: Path): Selection {
  return { nodes: [path], current: path, wire: null };
}

/**
 * Exactly `paths` (repeats dropped). The current node is `current` when it is
 * among them, else the last of them; with no paths the selection is empty.
 */
export function selectNodes(paths: readonly Path[], current: Path | null = null): Selection {
  const nodes = withoutRepeats(paths);
  return { nodes, current: pickCurrent(nodes, current), wire: null };
}

/** Only the wire into `to`; selecting a wire clears the nodes. */
export function selectWire(to: InputRef): Selection {
  return { nodes: [], current: null, wire: to };
}

/**
 * `paths` added to the selected nodes (a selected wire is dropped). The current
 * node becomes `current` when given, else stays, else is the last path added.
 * Adding nothing leaves the selection as it is.
 */
export function addNodes(selection: Selection, paths: readonly Path[], current: Path | null = null): Selection {
  if (paths.length === 0) return selection;
  const nodes = withoutRepeats([...selection.nodes, ...paths]);
  const preferred = current ?? selection.current ?? paths[paths.length - 1] ?? null;
  return { nodes, current: pickCurrent(nodes, preferred), wire: null };
}

/**
 * `paths` taken out of the selected nodes. The current node stays when it is
 * still selected, else the last remaining node becomes current.
 */
export function removeNodes(selection: Selection, paths: readonly Path[]): Selection {
  const removed = new Set(paths);
  const nodes = selection.nodes.filter((path) => !removed.has(path));
  if (nodes.length === selection.nodes.length) return selection;
  return { nodes, current: pickCurrent(nodes, selection.current), wire: selection.wire };
}

export function isSelected(selection: Selection, path: Path): boolean {
  return selection.nodes.includes(path);
}

/**
 * Keeps the selection in step with core's events: a rename carries selected
 * nodes (and the selected wire's input end) to their new paths; a selected
 * multi-input wire follows reorders and the list closing up (ADR 0008), and is
 * dropped when it is disconnected; anything no longer in `graph` is dropped.
 * Returns `selection` itself when nothing changed.
 */
export function followSelection(
  selection: Selection,
  events: readonly StoreEvent[],
  graph: Graph,
  types: NodeTypeRegistry,
): Selection {
  let nodes: readonly Path[] = selection.nodes;
  let current = selection.current;
  let wire = selection.wire;
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    if (event === undefined) continue;
    if (event.type === "graph:replaced") return EMPTY_SELECTION;
    if (event.type === "node:renamed") {
      for (const { from, to } of event.renames) {
        if (nodes.includes(from)) nodes = nodes.map((path) => (path === from ? to : path));
        if (current === from) current = to;
        if (wire !== null && wire.node === from) wire = { node: to, input: wire.input };
      }
    } else if (wire !== null && event.type === "wire:reordered" && event.node === wire.node) {
      const moved = reorderedIndex(wire.input, event.from, event.to);
      if (moved !== wire.input) wire = { node: wire.node, input: moved };
    } else if (wire !== null && event.type === "wire:disconnected" && event.to.node === wire.node) {
      // A disconnect followed by a connect into the same input is a replacement: nothing shifts.
      const next = events[index + 1];
      const replaced = next?.type === "wire:connected" && sameInput(next.to, event.to);
      if (!replaced) wire = afterDisconnect(wire, event.to.input, multiInputStart(graph, types, wire.node));
    }
  }
  if (nodes.some((path) => graph.nodes[path] === undefined)) nodes = nodes.filter((path) => graph.nodes[path] !== undefined);
  if (wire !== null && !hasWireInto(graph, wire)) wire = null;
  if (nodes === selection.nodes && current === selection.current && wire === selection.wire) return selection;
  return { nodes, current: pickCurrent(nodes, current), wire };
}

/** `preferred` when it is in `nodes`, else the last of `nodes`, else null. */
function pickCurrent(nodes: readonly Path[], preferred: Path | null): Path | null {
  if (preferred !== null && nodes.includes(preferred)) return preferred;
  return nodes[nodes.length - 1] ?? null;
}

function withoutRepeats(paths: readonly Path[]): Path[] {
  return [...new Set(paths)];
}

/** Where the wire at `input` is after the wire at `from` moved to `to`. */
function reorderedIndex(input: number, from: number, to: number): number {
  if (input === from) return to;
  if (from < to && input > from && input <= to) return input - 1;
  if (to < from && input >= to && input < from) return input + 1;
  return input;
}

/** The selected wire after the wire into `removed` was disconnected: gone, shifted down, or unchanged. */
function afterDisconnect(wire: InputRef, removed: number, first: number | null): InputRef | null {
  if (wire.input === removed) return null;
  if (first !== null && removed >= first && wire.input > removed) return { node: wire.node, input: wire.input - 1 };
  return wire;
}

/** The flat index where `path`'s multi-input starts, or null when it has none. */
function multiInputStart(graph: Graph, types: NodeTypeRegistry, path: Path): number | null {
  const found = graph.nodes[path];
  const ports = found === undefined ? undefined : portsOf(found, types);
  return ports?.multiInput === undefined ? null : ports.inputs.length;
}

function hasWireInto(graph: Graph, to: InputRef): boolean {
  return graph.wires.some((wire) => sameInput(wire.to, to));
}

function sameInput(a: InputRef, b: InputRef): boolean {
  return a.node === b.node && a.input === b.input;
}

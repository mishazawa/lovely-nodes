import { getNodeType, type Graph, type InputRef, type NodeTypeRegistry, type Path, type StoreEvent } from "@lovely-nodes/core";
import { EMPTY_SELECTION, type Selection } from "./scene.js";

/**
 * Keeps the selection in step with core's events: a rename carries the
 * selected node (or the selected wire's input end) to its new path; a selected
 * multi-input wire follows reorders and the list closing up (ADR 0008), and is
 * dropped when it is disconnected; anything no longer in `graph` is dropped.
 */
export function followSelection(
  selection: Selection,
  events: readonly StoreEvent[],
  graph: Graph,
  types: NodeTypeRegistry,
): Selection {
  let node = selection.node;
  let wire = selection.wire;
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    if (event === undefined) continue;
    if (event.type === "graph:replaced") return EMPTY_SELECTION;
    if (event.type === "node:renamed") {
      for (const { from, to } of event.renames) {
        if (node === from) node = to;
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
  if (node !== null && graph.nodes[node] === undefined) node = null;
  if (wire !== null && !hasWireInto(graph, wire)) wire = null;
  if (node === selection.node && wire === selection.wire) return selection;
  return { node, wire };
}

export function selectNode(path: Path): Selection {
  return { node: path, wire: null };
}

export function selectWire(to: InputRef): Selection {
  return { node: null, wire: to };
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

/** The flat index where `path`'s multi-input starts, or null when its type has none. */
function multiInputStart(graph: Graph, types: NodeTypeRegistry, path: Path): number | null {
  const found = graph.nodes[path];
  const nodeType = found === undefined ? undefined : getNodeType(types, found.type);
  return nodeType?.multiInput === undefined ? null : nodeType.inputs.length;
}

function hasWireInto(graph: Graph, to: InputRef): boolean {
  return graph.wires.some((wire) => sameInput(wire.to, to));
}

function sameInput(a: InputRef, b: InputRef): boolean {
  return a.node === b.node && a.input === b.input;
}

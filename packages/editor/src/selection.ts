import type { Graph, InputRef, Path, StoreEvent } from "@lovely-nodes/core";
import { EMPTY_SELECTION, type Selection } from "./scene.js";

/**
 * Keeps the selection in step with core's events: a rename carries the
 * selected node (or the selected wire's input end) to its new path; anything
 * no longer in `graph` is dropped.
 */
export function followSelection(selection: Selection, events: readonly StoreEvent[], graph: Graph): Selection {
  let node = selection.node;
  let wire = selection.wire;
  for (const event of events) {
    if (event.type === "graph:replaced") return EMPTY_SELECTION;
    if (event.type !== "node:renamed") continue;
    for (const { from, to } of event.renames) {
      if (node === from) node = to;
      if (wire !== null && wire.node === from) wire = { node: to, input: wire.input };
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

function hasWireInto(graph: Graph, to: InputRef): boolean {
  return graph.wires.some((wire) => wire.to.node === to.node && wire.to.input === to.input);
}

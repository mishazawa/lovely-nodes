import { applyTransaction, type Command, type Graph, type NodeTypeRegistry, type Path, type Wire } from "@lovely-nodes/core";
import { chainBridge } from "./chain-bridge.js";
import type { GestureState } from "./gesture.js";

/**
 * The commands that shake `paths` loose (docs/editor/gestures.md "Shake a node out of a
 * chain"): wires between two of them stay; every wire to or from the outside
 * is disconnected. When they form one unbroken chain with one wire in at the
 * top and one consumer at the bottom, that source is first connected to the
 * consumer, as Delete does it (`chainBridge`); the connect replaces the
 * chain's wire into the consumer, so a multi-input keeps its order. The other
 * disconnects run highest input first per node, so a multi-input's indices
 * stay valid. Null when no wire crosses the set's edge: the shake is ignored.
 */
export function shakeLooseCommands(graph: Graph, paths: readonly Path[]): readonly Command[] | null {
  const inside = new Set(paths);
  const crossing: Wire[] = [];
  for (const wire of graph.wires) {
    if (inside.has(wire.from.node) !== inside.has(wire.to.node)) crossing.push(wire);
  }
  if (crossing.length === 0) return null;

  const commands: Command[] = [];
  const bridge = chainBridge(graph, paths);
  if (bridge !== null) commands.push({ type: "wire/connect", from: bridge.from, to: bridge.to });
  const loose = crossing.filter((wire) => bridge === null || wire.to.node !== bridge.to.node || wire.to.input !== bridge.to.input);
  loose.sort((a, b) => (a.to.node === b.to.node ? b.to.input - a.to.input : a.to.node < b.to.node ? -1 : 1));
  for (const wire of loose) commands.push({ type: "wire/disconnect", to: wire.to });
  return commands;
}

/** A shake that took effect: its commands, and the graph they lead to (what the drag shows). */
export type ShakenLoose = {
  readonly commands: readonly Command[];
  readonly graph: Graph;
};

/** `shakeLooseCommands` with the graph after them; null when the shake is ignored or the commands are refused. */
export function shakeLoose(graph: Graph, types: NodeTypeRegistry, paths: readonly Path[]): ShakenLoose | null {
  const commands = shakeLooseCommands(graph, paths);
  if (commands === null) return null;
  const result = applyTransaction(graph, commands, types);
  return result.ok ? { commands, graph: result.graph } : null;
}

/** The graph to draw while `state`'s drag is under way: after the shake once a node drag was shaken loose. */
export function graphWhileDragging(state: GestureState, graph: Graph): Graph {
  const drag = state.drag;
  return drag?.kind === "nodes" && drag.loose != null ? drag.loose.graph : graph;
}

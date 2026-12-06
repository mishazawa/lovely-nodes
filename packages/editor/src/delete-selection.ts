import type { Command, Graph } from "@lovely-nodes/core";
import { chainBridge } from "./chain-bridge.js";
import type { Selection } from "./scene.js";

/**
 * The one transaction that deletes the selection, or null when nothing
 * selected is in `graph`. A selected wire is disconnected. Selected nodes are
 * deleted; when they form one unbroken chain with one wire in at the top and
 * one consumer at the bottom, that wire's source is first connected to the
 * consumer (replacing the chain's wire into it, so a multi-input keeps its
 * order). Otherwise their wires are just removed.
 */
export function deleteSelectionCommands(graph: Graph, selection: Selection): Command[] | null {
  const wire = selection.wire;
  if (wire !== null) {
    const wired = graph.wires.some((candidate) => candidate.to.node === wire.node && candidate.to.input === wire.input);
    return wired ? [{ type: "wire/disconnect", to: wire }] : null;
  }
  const paths = selection.nodes.filter((path) => graph.nodes[path] !== undefined);
  if (paths.length === 0) return null;

  const commands: Command[] = [];
  const bridge = chainBridge(graph, paths);
  if (bridge !== null) commands.push({ type: "wire/connect", from: bridge.from, to: bridge.to });
  for (const path of paths) commands.push({ type: "node/delete", path });
  return commands;
}

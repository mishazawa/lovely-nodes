import type { Command, Graph, Path, Wire } from "@lovely-nodes/core";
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

/**
 * When `paths` form one chain (each feeding the next through a single wire)
 * with exactly one wire coming in from outside, into the top, and exactly one
 * going out, from the bottom: the wire to make from that incoming wire's
 * source to the outgoing wire's input. Otherwise null.
 */
export function chainBridge(graph: Graph, paths: readonly Path[]): Wire | null {
  const inside = new Set(paths);
  const incoming: Wire[] = [];
  const outgoing: Wire[] = [];
  const innerIn = new Map<Path, number>();
  const innerOut = new Map<Path, number>();
  let inner = 0;
  for (const wire of graph.wires) {
    const fromInside = inside.has(wire.from.node);
    const toInside = inside.has(wire.to.node);
    if (fromInside && toInside) {
      inner++;
      innerOut.set(wire.from.node, (innerOut.get(wire.from.node) ?? 0) + 1);
      innerIn.set(wire.to.node, (innerIn.get(wire.to.node) ?? 0) + 1);
    } else if (toInside) {
      incoming.push(wire);
    } else if (fromInside) {
      outgoing.push(wire);
    }
  }
  const into = incoming[0];
  const out = outgoing[0];
  if (incoming.length !== 1 || outgoing.length !== 1 || into === undefined || out === undefined) return null;

  // n nodes joined by n - 1 wires, none with two wires in or out inside, and
  // a single node with nothing feeding it from inside: a single chain.
  if (inner !== inside.size - 1) return null;
  let tops = 0;
  for (const path of inside) {
    const fedBy = innerIn.get(path) ?? 0;
    const feeds = innerOut.get(path) ?? 0;
    if (fedBy > 1 || feeds > 1) return null;
    if (fedBy === 0) {
      tops++;
      if (path !== into.to.node) return null;
    }
    if (feeds === 0 && path !== out.from.node) return null;
  }
  if (tops !== 1) return null;
  return { from: into.from, to: out.to };
}

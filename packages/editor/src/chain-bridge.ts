import type { Graph, Path, Wire } from "@lovely-nodes/core";

/**
 * When `paths` form one chain (each feeding the next through a single wire)
 * with exactly one wire coming in from outside, into the top, and exactly one
 * going out, from the bottom: the wire to make from that incoming wire's
 * source to the outgoing wire's input. Otherwise null. Shared by Delete and
 * the shake (docs/editor/selection.md, gestures.md "Shake a node out of a chain").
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

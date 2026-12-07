import type { Wire } from "./graph.js";
import type { Path } from "./path.js";

/**
 * Lookups over a wire list, so finding the wires at a node costs no scan of the whole
 * list. Each list keeps the order of the wire list it was built from.
 */
export type WireIndex = {
  /** Wires into each node, keyed by input index. */
  readonly into: ReadonlyMap<Path, ReadonlyMap<number, Wire>>;
  /** Wires out of each node. */
  readonly from: ReadonlyMap<Path, readonly Wire[]>;
};

// Wire lists in a graph are never mutated once built (updates make new lists), so an
// index stays valid for as long as its list lives.
const cache = new WeakMap<readonly Wire[], WireIndex>();

/** The index of `wires`, built on first use and cached by the list's identity. */
export function wireIndex(wires: readonly Wire[]): WireIndex {
  const cached = cache.get(wires);
  if (cached !== undefined) return cached;
  const index = buildWireIndex(wires);
  cache.set(wires, index);
  return index;
}

function buildWireIndex(wires: readonly Wire[]): WireIndex {
  const into = new Map<Path, Map<number, Wire>>();
  const from = new Map<Path, Wire[]>();
  for (const wire of wires) {
    let inputs = into.get(wire.to.node);
    if (inputs === undefined) {
      inputs = new Map();
      into.set(wire.to.node, inputs);
    }
    inputs.set(wire.to.input, wire);
    let outputs = from.get(wire.from.node);
    if (outputs === undefined) {
      outputs = [];
      from.set(wire.from.node, outputs);
    }
    outputs.push(wire);
  }
  return { into, from };
}

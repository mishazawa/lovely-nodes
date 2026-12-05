import type { InputRef, Wire } from "./graph.js";
import type { Path } from "./path.js";

/** Order of wires in a graph: by the `to` end, path then input index. */
export function compareWires(a: Wire, b: Wire): number {
  if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
  return a.to.input - b.to.input;
}

export function wireInto(wires: readonly Wire[], to: InputRef): Wire | undefined {
  return wires.find((wire) => wire.to.node === to.node && wire.to.input === to.input);
}

/** A new list with the wire into `to` removed. */
export function withoutWireInto(wires: readonly Wire[], to: InputRef): Wire[] {
  return wires.filter((wire) => !(wire.to.node === to.node && wire.to.input === to.input));
}

/** A new list with `wire` added in sorted position; its input must be free. */
export function withWire(wires: readonly Wire[], wire: Wire): Wire[] {
  const result = [...wires, wire];
  result.sort(compareWires);
  return result;
}

export function wiresTouching(wires: readonly Wire[], path: Path): Wire[] {
  return wires.filter((wire) => wire.from.node === path || wire.to.node === path);
}

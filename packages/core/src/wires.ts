import type { InputRef, Wire } from "./graph.js";
import type { Path } from "./path.js";
import { wireIndex } from "./wire-index.js";

/** Order of wires in a graph: by the `to` end, path then input index. */
export function compareWires(a: Wire, b: Wire): number {
  if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
  return a.to.input - b.to.input;
}

export function wireInto(wires: readonly Wire[], to: InputRef): Wire | undefined {
  return wireIndex(wires).into.get(to.node)?.get(to.input);
}

/** The wires into `node`, in list order. */
export function wiresInto(wires: readonly Wire[], node: Path): readonly Wire[] {
  const inputs = wireIndex(wires).into.get(node);
  return inputs === undefined ? [] : [...inputs.values()];
}

/** The wires out of `node`, in list order. */
export function wiresFrom(wires: readonly Wire[], node: Path): readonly Wire[] {
  return wireIndex(wires).from.get(node) ?? [];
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

/** Whether `to` is `from` or lies downstream of it, following wires from outputs to inputs. */
export function reaches(wires: readonly Wire[], from: Path, to: Path): boolean {
  const index = wireIndex(wires);
  const seen = new Set<Path>([from]);
  const pending: Path[] = [from];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) break;
    if (current === to) return true;
    for (const wire of index.from.get(current) ?? []) {
      if (!seen.has(wire.to.node)) {
        seen.add(wire.to.node);
        pending.push(wire.to.node);
      }
    }
  }
  return false;
}

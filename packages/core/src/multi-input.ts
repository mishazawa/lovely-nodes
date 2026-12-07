import type { Command } from "./command.js";
import type { Wire } from "./graph.js";
import type { InputPort } from "./node-type.js";
import type { Path } from "./path.js";
import type { NodePorts } from "./ports.js";
import { wiresInto } from "./wires.js";

/**
 * The port declaring input `index`: a fixed input, or the multi-input for every index
 * from `inputs.length` on (flat numbering). Undefined when the node has no such input.
 */
export function inputPortAt(ports: NodePorts, index: number): InputPort | undefined {
  if (!Number.isInteger(index) || index < 0) return undefined;
  if (index < ports.inputs.length) return ports.inputs[index];
  return ports.multiInput;
}

/** Whether input `index` belongs to the node's multi-input. */
export function isMultiIndex(ports: NodePorts | undefined, index: number): boolean {
  return ports?.multiInput !== undefined && index >= ports.inputs.length;
}

/** How many wires enter `node`'s multi-input, which starts at input `first`. */
export function multiWireCount(wires: readonly Wire[], node: Path, first: number): number {
  let count = 0;
  for (const wire of wiresInto(wires, node)) {
    if (wire.to.input >= first) count++;
  }
  return count;
}

/**
 * A new list where the wires into `node`'s multi-input (inputs `first` on) are
 * renumbered `first`, `first + 1`, … in their current order, closing any gap.
 */
export function compactMultiInput(wires: readonly Wire[], node: Path, first: number): Wire[] {
  const result: Wire[] = [];
  let next = first;
  for (const wire of wires) {
    if (wire.to.node !== node || wire.to.input < first) {
      result.push(wire);
      continue;
    }
    result.push(wire.to.input === next ? wire : { from: wire.from, to: { node, input: next } });
    next++;
  }
  return result;
}

/**
 * Commands that put a removed multi-input wire back at its original position, when the
 * multi-input currently ends at `end` (the index the next appended wire gets): append,
 * then move it into place. A wire that was last needs only the append.
 */
export function reinsertCommands(wire: Wire, end: number): Command[] {
  const append: Command = { type: "wire/connect", from: wire.from, to: { node: wire.to.node, input: end } };
  if (wire.to.input >= end) return [append];
  return [append, { type: "wire/reorder", node: wire.to.node, from: end, to: wire.to.input }];
}

import type { Command } from "./command.js";
import type { Graph, OutputRef, Wire } from "./graph.js";
import { reinsertCommands } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import type { Path } from "./path.js";
import { portsOf } from "./ports.js";

/**
 * A wire a planner disconnects before moving nodes, and the wire that takes its place
 * afterwards, in the paths nodes have then; undefined when nothing takes its place.
 * A replacement keeps the original input index; in a multi-input it keeps its place in
 * the order, and the wires after a dropped one close up.
 */
export type Rewire = { readonly original: Wire; readonly replacement: Wire | undefined };

/** `wire/disconnect` for each wire, highest input first per node so every index stays valid. */
export function disconnectCommands(wires: readonly Wire[]): Command[] {
  const sorted = [...wires].sort((a, b) => {
    if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
    return b.to.input - a.to.input;
  });
  const commands: Command[] = [];
  for (const wire of sorted) commands.push({ type: "wire/disconnect", to: wire.to });
  return commands;
}

/**
 * Commands that connect every replacement once all the originals are disconnected
 * (wires `graph` still has, into the same nodes, stay where they are). A wire into a
 * multi-input is re-inserted at its place among the wires that stay, lowest first.
 */
export function reconnectCommands(graph: Graph, types: NodeTypeRegistry, rewires: readonly Rewire[]): Command[] {
  const byTarget = new Map<Path, Rewire[]>();
  for (const rewire of rewires) {
    const target = rewire.original.to.node;
    const group = byTarget.get(target) ?? [];
    group.push(rewire);
    byTarget.set(target, group);
  }

  const commands: Command[] = [];
  for (const target of [...byTarget.keys()].sort()) {
    commands.push(...reconnectInto(graph, types, target, byTarget.get(target) ?? []));
  }
  return commands;
}

function reconnectInto(graph: Graph, types: NodeTypeRegistry, target: Path, rewires: readonly Rewire[]): Command[] {
  const node = graph.nodes[target];
  const ports = node === undefined ? undefined : portsOf(node, types);
  const first = ports?.multiInput === undefined ? Infinity : ports.inputs.length;

  const commands: Command[] = [];
  const multi = new Map<number, Rewire>();
  for (const rewire of rewires) {
    if (rewire.original.to.input >= first) {
      multi.set(rewire.original.to.input, rewire);
    } else if (rewire.replacement !== undefined) {
      commands.push(connect(rewire.replacement.from, rewire.replacement.to.node, rewire.replacement.to.input));
    }
  }
  if (multi.size === 0) return commands;

  // Walk the multi-input in order: a wire that stays or is replaced takes the next
  // place, a dropped one gives its place up.
  const multiWires = graph.wires
    .filter((wire) => wire.to.node === target && wire.to.input >= first)
    .sort((a, b) => a.to.input - b.to.input);
  const placed: Wire[] = [];
  let stays = 0;
  let place = first;
  for (const wire of multiWires) {
    const rewire = multi.get(wire.to.input);
    if (rewire === undefined) {
      stays++;
      place++;
    } else if (rewire.replacement !== undefined) {
      placed.push({ from: rewire.replacement.from, to: { node: rewire.replacement.to.node, input: place } });
      place++;
    }
  }

  let end = first + stays;
  for (const wire of placed) {
    commands.push(...reinsertCommands(wire, end));
    end++;
  }
  return commands;
}

function connect(from: OutputRef, node: Path, input: number): Command {
  return { type: "wire/connect", from, to: { node, input } };
}

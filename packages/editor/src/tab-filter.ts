import {
  acceptsPortType,
  parentOf,
  portsOf,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type PortType,
  type Wire,
} from "@lovely-nodes/core";
import { wireSourceType } from "./port-choice.js";
import type { Selection } from "./scene.js";

/**
 * How the Tab menu narrows the node types by port type (ADR 0004). With an
 * `outputType`, only types with an input accepting it are offered, unless
 * `showAll` is on. A null `outputType` offers every type. With `through` (a
 * wire is selected, so the new node is inserted into it), types without an
 * input or without an output are never offered, `showAll` or not.
 */
export type TabMenuFilter = {
  readonly outputType: PortType | null;
  readonly showAll: boolean;
  readonly through?: boolean;
};

export const NO_TAB_FILTER: TabMenuFilter = { outputType: null, showAll: false };

export type TabFilterInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly selection: Selection;
  /** The network the view shows; a selected node elsewhere does not filter. */
  readonly network: Path;
  /** The output of the dragged wire the menu was opened from; it filters in place of the selection. Absent or null otherwise. */
  readonly from?: OutputRef | null;
};

/**
 * The port type the Tab menu filters by: the current node's output 0, the
 * output `tabCreate` wires from; with a wire selected, the type it carries
 * (`wireSourceType`); opened from a dragged wire, the type of its output.
 * An output typed `*` (a block's begin or end) is followed to the type that
 * reaches it (ADR 0030); one that stays `*` filters nothing.
 * Null, so every type shows, when nothing is selected,
 * the node or wire is in another network, or the node has no output (or an
 * unknown type), since then no wire will be made.
 */
export function tabFilterOutputType(input: TabFilterInput): PortType | null {
  return anyTypeShowsAll(sourceType(input));
}

function sourceType(input: TabFilterInput): PortType | null {
  const from = input.from ?? null;
  if (from !== null) return wireSourceType(input.graph, input.types, from);
  const wire = selectedWire(input);
  if (wire !== undefined) return wireSourceType(input.graph, input.types, wire.from);
  const selected = input.selection.current;
  if (selected === null || parentOf(selected) !== input.network) return null;
  const node = input.graph.nodes[selected];
  if (node === undefined) return null;
  const own = portsOf(node, input.types)?.outputs[0]?.type ?? null;
  // A `*` output (a block's begin or end) stands for what reaches it.
  return own === "*" ? wireSourceType(input.graph, input.types, { node: selected, output: 0 }) : own;
}

/** An output still typed `*` may carry anything, so it filters nothing. */
function anyTypeShowsAll(portType: PortType | null): PortType | null {
  return portType === "*" ? null : portType;
}

/** True when a wire of the current network is selected: the Tab menu then offers only types it can insert into it. */
export function tabFilterThrough(input: TabFilterInput): boolean {
  if ((input.from ?? null) !== null) return false;
  return selectedWire(input) !== undefined;
}

function selectedWire(input: TabFilterInput): Wire | undefined {
  const to = input.selection.wire;
  if (to === null || parentOf(to.node) !== input.network) return undefined;
  return input.graph.wires.find((wire) => wire.to.node === to.node && wire.to.input === to.input);
}

/**
 * True when the filter lets `nodeType` through: it has a fixed input or a
 * multi-input accepting the filtered type, and with `through` an input and an output.
 */
export function passesTabFilter(types: NodeTypeRegistry, nodeType: NodeTypeRef, filter: TabMenuFilter): boolean {
  const { outputType } = filter;
  // The ports a fresh node of this type would have.
  const found = portsOf({ type: nodeType, parms: {} }, types);
  if (filter.through === true) {
    if (found === undefined || found.outputs.length === 0) return false;
    if (found.inputs.length === 0 && found.multiInput === undefined) return false;
  }
  if (outputType === null || filter.showAll) return true;
  if (found === undefined) return false;
  for (const port of found.inputs) {
    if (acceptsPortType(port, outputType)) return true;
  }
  return found.multiInput !== undefined && acceptsPortType(found.multiInput, outputType);
}

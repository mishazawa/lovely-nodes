import {
  acceptsPortType,
  parentOf,
  portsOf,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type Path,
  type PortType,
} from "@lovely-nodes/core";
import type { Selection } from "./scene.js";

/**
 * How the Tab menu narrows the node types by port type (ADR 0004). With an
 * `outputType`, only types with an input accepting it are offered, unless
 * `showAll` is on. A null `outputType` offers every type.
 */
export type TabMenuFilter = {
  readonly outputType: PortType | null;
  readonly showAll: boolean;
};

export const NO_TAB_FILTER: TabMenuFilter = { outputType: null, showAll: false };

export type TabFilterInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly selection: Selection;
  /** The network the view shows; a selected node elsewhere does not filter. */
  readonly network: Path;
};

/**
 * The port type the Tab menu filters by: the current node's output 0, the
 * output `tabCreate` wires from. Null, so every type shows, when nothing is
 * selected, the node is in another network, or it has no output (or an
 * unknown type), since then no wire will be made.
 */
export function tabFilterOutputType(input: TabFilterInput): PortType | null {
  const selected = input.selection.current;
  if (selected === null || parentOf(selected) !== input.network) return null;
  const node = input.graph.nodes[selected];
  if (node === undefined) return null;
  return portsOf(node, input.types)?.outputs[0]?.type ?? null;
}

/** True when the filter lets `nodeType` through: it has a fixed input or a multi-input accepting the filtered type. */
export function passesTabFilter(types: NodeTypeRegistry, nodeType: NodeTypeRef, filter: TabMenuFilter): boolean {
  const { outputType } = filter;
  if (outputType === null || filter.showAll) return true;
  // The ports a fresh node of this type would have.
  const found = portsOf({ type: nodeType, parms: {} }, types);
  if (found === undefined) return false;
  for (const port of found.inputs) {
    if (acceptsPortType(port, outputType)) return true;
  }
  return found.multiInput !== undefined && acceptsPortType(found.multiInput, outputType);
}

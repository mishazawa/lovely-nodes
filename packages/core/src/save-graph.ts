import { normalizeFlags } from "./flags.js";
import type { Graph, ParmValue } from "./graph.js";
import { FORMAT_MARKER, FORMAT_VERSION, type GraphDocument, type SavedNode, type SavedWire } from "./json-format.js";
import type { Path } from "./path.js";
import { compareWires } from "./wires.js";

/**
 * The graph as a format v1 document. Deterministic: nodes sorted by path, parms by
 * name, wires by their `to` end, and keys in a fixed order, so equal graphs
 * stringify to identical text.
 */
export function saveGraph(graph: Graph): GraphDocument {
  const nodes: Record<Path, SavedNode> = {};
  for (const path of Object.keys(graph.nodes).sort()) {
    const node = graph.nodes[path];
    if (node === undefined) continue;
    const parms = sortedParms(node.parms);
    const flags = normalizeFlags(node.flags);
    nodes[path] = Object.keys(flags).length === 0 ? { type: node.type, parms } : { type: node.type, parms, flags };
  }

  const wires: SavedWire[] = [];
  for (const wire of [...graph.wires].sort(compareWires)) {
    wires.push({
      from: { node: wire.from.node, output: wire.from.output },
      to: { node: wire.to.node, input: wire.to.input },
    });
  }

  return { format: FORMAT_MARKER, version: FORMAT_VERSION, nodes, wires };
}

function sortedParms(parms: Readonly<Record<string, ParmValue>>): Record<string, ParmValue> {
  const sorted: Record<string, ParmValue> = {};
  for (const name of Object.keys(parms).sort()) {
    const value = parms[name];
    if (value !== undefined) sorted[name] = value;
  }
  return sorted;
}

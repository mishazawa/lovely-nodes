import { portsOf, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";

/**
 * How many inputs `path` has in `graph`: its fixed inputs, plus one per wire into its
 * multi-input (flat numbering, ADR 0008: those wires are inputs `inputs.length` and up,
 * with no gaps). Zero for a missing node or an unknown type.
 */
export function inputCountOf(graph: Graph, types: NodeTypeRegistry, path: Path): number {
  const node = graph.nodes[path];
  const ports = node === undefined ? undefined : portsOf(node, types);
  if (ports === undefined) return 0;
  const fixed = ports.inputs.length;
  if (ports.multiInput === undefined) return fixed;
  let multiWires = 0;
  for (const wire of graph.wires) {
    if (wire.to.node === path && wire.to.input >= fixed) multiWires++;
  }
  return fixed + multiWires;
}

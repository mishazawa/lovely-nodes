import { sourceThroughSubnets } from "./effective-source.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { compactMultiInput } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import type { Path } from "./path.js";
import { portsOf } from "./ports.js";
import { unchangedRewrite, type Rewrite } from "./rewrite.js";
import { isDot } from "./dot.js";
import { isSubnet, isSubnetBoundary } from "./subnet.js";

/** Whether flattening removes the node: a subnet, `subnet_input`, `subnet_output` or dot. */
function isRemovedByFlatten(node: GraphNode): boolean {
  return isSubnet(node) || isSubnetBoundary(node) || isDot(node);
}

/**
 * The graph with every subnet boundary crossed by plain wires (ADR 0012): each wire is
 * re-sourced to the output it really stands for (`sourceThroughSubnets`: a `subnet_input`
 * becomes what feeds that subnet input outside, a subnet output what feeds its
 * `subnet_output` inside, output 0 falling back to the inner display node, a bypassed
 * subnet its input 0, a dot what reaches its input), then subnets, `subnet_input`,
 * `subnet_output` and dot nodes are dropped (ADR 0015: compile removes dots here, before
 * the rewrite passes, so they fold across a dot). Nodes inside subnets keep their real paths, so whatever names them (source
 * map, problems) still names the user's nodes.
 *
 * A wire whose source leads to nothing (an unwired subnet input, a subnet output with
 * nothing inside) is removed, leaving its input empty as `validate` already sees it; the
 * multi-input it fed is compacted. Removed subnets and dots whose output 0 stands for
 * output 0 of a node are listed in `replacedBy`. No node is created, so `origins` is
 * empty. Pure; a graph without subnets or dots comes back as the same object.
 */
export function flattenSubnets(graph: Graph, types: NodeTypeRegistry): Rewrite {
  const nodes: Record<Path, GraphNode> = {};
  const replacedBy: Record<Path, Path> = {};
  let removedAny = false;
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (!isRemovedByFlatten(node)) {
      nodes[path] = node;
      continue;
    }
    removedAny = true;
    if (!isSubnet(node) && !isDot(node)) continue;
    const standIn = sourceThroughSubnets(graph, { node: path, output: 0 });
    if (standIn !== undefined && standIn.output === 0) replacedBy[path] = standIn.node;
  }
  if (!removedAny) return unchangedRewrite(graph);

  let wires: Wire[] = [];
  const emptied = new Set<Path>();
  for (const wire of graph.wires) {
    if (!Object.hasOwn(nodes, wire.to.node)) continue;
    const from = sourceThroughSubnets(graph, wire.from);
    if (from === undefined) {
      emptied.add(wire.to.node);
      continue;
    }
    wires.push(from === wire.from ? wire : { from, to: wire.to });
  }
  for (const path of emptied) {
    const node = nodes[path];
    const ports = node === undefined ? undefined : portsOf(node, types);
    if (ports?.multiInput !== undefined) wires = compactMultiInput(wires, path, ports.inputs.length);
  }
  return { graph: { nodes, wires }, origins: {}, replacedBy };
}

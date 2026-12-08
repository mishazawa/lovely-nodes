import {
  ROOT,
  SUBNET_INPUT_TYPE,
  blockLinkOf,
  blockRoleOf,
  displayHolder,
  isSubnet,
  parentOf,
  subnetOutputNode,
  type Graph,
  type GraphNode,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
} from "@lovely-nodes/core";

export type UpstreamResult =
  | { readonly ok: true; readonly graph: Graph }
  | { readonly ok: false; readonly loop: Path };

/** The output wired into `input` of `node`, if any. */
function sourceInto(graph: Graph, node: Path, input: number): OutputRef | undefined {
  return graph.wires.find((wire) => wire.to.node === node && wire.to.input === input)?.from;
}

/**
 * The outputs a node reads to produce `ref`: every wire into an ordinary node (bypassed
 * or not); for a subnet, the `subnet_output` standing for that output inside (output 0
 * falls back to the inner display node), or input 0 when the subnet is bypassed; for a
 * `subnet_input`, what feeds that input of its subnet outside (ADR 0012).
 */
function readsOf(graph: Graph, node: GraphNode, ref: OutputRef): OutputRef[] {
  if (isSubnet(node)) {
    if (node.flags.bypass === true) {
      const forwarded = sourceInto(graph, ref.node, 0);
      return forwarded === undefined ? [] : [forwarded];
    }
    const outputNode = subnetOutputNode(graph, ref.node, ref.output);
    if (outputNode !== undefined) return [{ node: outputNode, output: 0 }];
    const display = ref.output === 0 ? displayHolder(graph, ref.node) : undefined;
    return display === undefined ? [] : [{ node: display, output: 0 }];
  }
  if (node.type === SUBNET_INPUT_TYPE) {
    const input = node.parms["input"];
    if (typeof input !== "number" || !Number.isInteger(input) || input < 1) return [];
    const source = sourceInto(graph, parentOf(ref.node), input - 1);
    return source === undefined ? [] : [source];
  }
  const reads: OutputRef[] = [];
  for (const wire of graph.wires) {
    if (wire.to.node === ref.node) reads.push(wire.from);
  }
  return reads;
}

/** A subnet is walked once per output read, since each output has its own inside; any other node once. */
function visitKey(graph: Graph, ref: OutputRef): string {
  return isSubnet(graph.nodes[ref.node]) ? `${ref.node}#o${String(ref.output)}` : ref.node;
}

/**
 * The target, every node it reads from directly or further up (bypassed or not), across
 * subnet boundaries, and the wires between them. Reading a subnet's output takes the
 * nodes inside that feed it; reading a `subnet_input` takes what feeds the subnet input
 * outside. Every node taken brings its enclosing subnets, so `validate` sees the
 * boundaries; a subnet's inputs nothing inside reads stay out. Problems in other
 * branches stay out of it. Reports the first node found on a loop instead of walking
 * forever.
 *
 * With `types`, a block is taken whole (ADR 0029): a begin or meta taken brings the end
 * its link names, and an end taken brings every begin and meta naming it, each with its
 * own upstream, until nothing more comes. So a read of a node inside a block (a tap, or
 * a target there) still sees the block's end and iterations, and `validate` sees the
 * block as it is in the whole graph.
 */
export function upstreamSubgraph(graph: Graph, target: Path, types?: NodeTypeRegistry): UpstreamResult {
  const nodes: Record<Path, GraphNode> = {};
  const done = new Set<string>();
  const onStack = new Set<string>();

  function take(path: Path, node: GraphNode): void {
    nodes[path] = node;
    for (let parent = parentOf(path); parent !== ROOT; parent = parentOf(parent)) {
      const enclosing = graph.nodes[parent];
      if (enclosing === undefined || Object.hasOwn(nodes, parent)) break;
      nodes[parent] = enclosing;
    }
  }

  function visit(ref: OutputRef): Path | undefined {
    const node = graph.nodes[ref.node];
    if (node === undefined) return undefined;
    const key = visitKey(graph, ref);
    if (onStack.has(key)) return ref.node;
    if (done.has(key)) return undefined;
    onStack.add(key);
    for (const read of readsOf(graph, node, ref)) {
      const loop = visit(read);
      if (loop !== undefined) return loop;
    }
    onStack.delete(key);
    done.add(key);
    take(ref.node, node);
    return undefined;
  }

  /** The other members of the block `path` belongs to, read in the whole graph. */
  function blockPartnersOf(path: Path, blockTypes: NodeTypeRegistry): Path[] {
    const role = blockRoleOf(graph.nodes[path], blockTypes);
    if (role === undefined) return [];
    if (role.role !== "end") {
      const link = blockLinkOf(graph.nodes, blockTypes, path);
      return link?.ok === true ? [link.end] : [];
    }
    const partners: Path[] = [];
    for (const other of Object.keys(graph.nodes)) {
      if (parentOf(other) !== parentOf(path)) continue;
      const link = blockLinkOf(graph.nodes, blockTypes, other);
      if (link?.ok === true && link.end === path) partners.push(other);
    }
    return partners.sort();
  }

  /** Takes the missing members of every block a taken node belongs to; the first loop found, if any. */
  function takeWholeBlocks(blockTypes: NodeTypeRegistry): Path | undefined {
    let added = true;
    while (added) {
      added = false;
      for (const path of Object.keys(nodes).sort()) {
        for (const partner of blockPartnersOf(path, blockTypes)) {
          if (Object.hasOwn(nodes, partner)) continue;
          const loop = visit({ node: partner, output: 0 });
          if (loop !== undefined) return loop;
          added = true;
        }
      }
    }
    return undefined;
  }

  const loop = visit({ node: target, output: 0 }) ?? (types === undefined ? undefined : takeWholeBlocks(types));
  if (loop !== undefined) return { ok: false, loop };
  const wires = graph.wires.filter((wire) => Object.hasOwn(nodes, wire.to.node) && Object.hasOwn(nodes, wire.from.node));
  return { ok: true, graph: { nodes, wires } };
}

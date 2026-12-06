import type { Graph, GraphNode, Wire } from "./graph.js";
import type { Path } from "./path.js";
import { wireInto } from "./wires.js";

/** Nodes in wire order, first (most upstream) to last; each feeds only the next. */
export type Chain = readonly Path[];

/** An adapter's rule for which nodes one pass can fold; it sees parms and flags, not just the type. */
export type IsFoldable = (node: GraphNode, path: Path) => boolean;

/**
 * The maximal foldable chains of `graph` (ADR 0011). A chain is a run of nodes, each
 * satisfying `isFoldable`, where every node but the last feeds the next from its output 0
 * into its input 0 and has no other consumer. The last node may have any number of
 * consumers, or none (the compile target). A node joins a chain only when it is read
 * as one-in, one-out: no wire into an input other than 0 and none out of an output
 * other than 0. Every such node is in exactly one chain, so single nodes are chains too.
 * Chains are ordered by their first node's path.
 */
export function findChains(graph: Graph, isFoldable: IsFoldable): Chain[] {
  const joinable = new Set<Path>();
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (isFoldable(node, path) && isOneInOneOut(graph.wires, path)) joinable.add(path);
  }

  const chains: Chain[] = [];
  for (const path of joinable) {
    if (nextInChain(graph, joinable, path) !== undefined) continue;
    const chain: Path[] = [path];
    let previous = previousInChain(graph, joinable, path);
    // A loop of foldable nodes never reaches here: none of them is a chain end.
    while (previous !== undefined && !chain.includes(previous)) {
      chain.unshift(previous);
      previous = previousInChain(graph, joinable, previous);
    }
    chains.push(chain);
  }
  chains.sort((a, b) => ((a[0] ?? "") < (b[0] ?? "") ? -1 : 1));
  return chains;
}

function isOneInOneOut(wires: readonly Wire[], path: Path): boolean {
  for (const wire of wires) {
    if (wire.to.node === path && wire.to.input !== 0) return false;
    if (wire.from.node === path && wire.from.output !== 0) return false;
  }
  return true;
}

/** The joinable node `path` alone feeds, when `path` has exactly that one consumer. */
function nextInChain(graph: Graph, joinable: ReadonlySet<Path>, path: Path): Path | undefined {
  const consumers = graph.wires.filter((wire) => wire.from.node === path);
  const only = consumers.length === 1 ? consumers[0] : undefined;
  if (only === undefined || only.to.input !== 0 || !joinable.has(only.to.node)) return undefined;
  return only.to.node;
}

/** The joinable node feeding `path`'s input 0, when `path` is its only consumer. */
function previousInChain(graph: Graph, joinable: ReadonlySet<Path>, path: Path): Path | undefined {
  const feed = wireInto(graph.wires, { node: path, input: 0 });
  if (feed === undefined || !joinable.has(feed.from.node)) return undefined;
  return nextInChain(graph, joinable, feed.from.node) === path ? feed.from.node : undefined;
}

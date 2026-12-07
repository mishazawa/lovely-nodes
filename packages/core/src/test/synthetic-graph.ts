// Test-only: large, deterministic graphs for benchmarks (`npm run bench`).
// Shared with the editor's benchmarks, which import it by relative path.
import type { Graph } from "../graph.js";
import { FORMAT_MARKER, FORMAT_VERSION, type GraphDocument, type SavedNode, type SavedWire } from "../json-format.js";
import { loadGraph } from "../load-graph.js";
import { createRegistry, type NodeTypeRegistry } from "../node-type.js";
import { ROOT, childPath, type Path } from "../path.js";
import { saveGraph } from "../save-graph.js";
import { SUBNET_TYPE, coreNodeTypes } from "../subnet.js";

export const SOURCE = "bench::source::v1";
export const FILTER = "bench::filter::v1";
/** No fixed inputs, one multi-input (Houdini's Merge). */
export const MERGE = "bench::merge::v1";

export const syntheticTypes: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: SOURCE, inputs: [], outputs: [{ type: "video" }], parms: [{ name: "seed", type: "int", default: 0 }] },
  {
    type: FILTER,
    inputs: [{ accepts: ["video"] }],
    outputs: [{ type: "video" }],
    parms: [{ name: "amount", type: "float", default: 1 }],
  },
  { type: MERGE, inputs: [], multiInput: { accepts: ["video"], min: 1 }, outputs: [{ type: "video" }], parms: [] },
]);

/** The nodes of one network by kind, in creation order (upstream first). */
export type NetworkNodes = {
  readonly sources: readonly Path[];
  readonly filters: readonly Path[];
  readonly merges: readonly Path[];
};

export type SyntheticGraph = {
  readonly graph: Graph;
  /** The same graph as a saved document (what `saveGraph` gives). */
  readonly document: GraphDocument;
  /** The root network's nodes, to pick benchmark targets from. */
  readonly root: NetworkNodes;
  /** The subnet with the most descendants (a nested subnet among them), or null without subnets. */
  readonly bigSubnet: Path | null;
  /** How many nodes the graph holds, subnets and their contents included. */
  readonly nodeCount: number;
};

export type SyntheticOptions = {
  /** Put a quarter of the nodes in a subnet holding a nested subnet, and an eighth in another. Default true. */
  readonly subnets?: boolean;
};

/** Nodes in one chain: a head and its filters. */
const CHAIN_LENGTH = 10;
/** Chains merged by one Merge. */
const CHAINS_PER_GROUP = 4;
/** The node of a chain whose output also starts the next chain (fan-out). */
const FAN_OUT_AT = 5;

/**
 * A graph of exactly `nodeCount` nodes (at least 8 with subnets, 1 without),
 * the same for the same arguments. Each network is a run of groups: four
 * chains of ten nodes feed one Merge; chains 1 and 3 branch off the middle of
 * chains 0 and 2 (fan-out), and every group after the first starts from the
 * previous group's Merge, so the network is one deep DAG. Leftover nodes
 * extend it as one chain. The last node of each network holds display.
 */
export function syntheticGraph(nodeCount: number, options: SyntheticOptions = {}): SyntheticGraph {
  const builder = documentBuilder();
  const withSubnets = options.subnets ?? true;
  if (!withSubnets) {
    const root = builder.network(ROOT, nodeCount);
    return finish(builder, root, null);
  }
  if (nodeCount < 8) throw new Error("a synthetic graph with subnets needs at least 8 nodes");
  const nested = Math.floor(nodeCount / 8);
  const outer = Math.floor(nodeCount / 4) - 1 - nested;
  const other = Math.floor(nodeCount / 8);
  const rootCount = nodeCount - 3 - outer - nested - other;

  const root = builder.network(ROOT, rootCount);
  const bigSubnet = builder.subnet(ROOT, "net1");
  builder.network(bigSubnet, outer);
  builder.network(builder.subnet(bigSubnet, "net2"), nested);
  builder.network(builder.subnet(ROOT, "net3"), other);
  return finish(builder, root, bigSubnet);
}

function finish(builder: DocumentBuilder, root: NetworkNodes, bigSubnet: Path | null): SyntheticGraph {
  const loaded = loadGraph(builder.document(), syntheticTypes);
  if (!loaded.ok) throw new Error(`synthetic graph does not load: ${loaded.errors[0]?.type ?? "?"}`);
  const graph = loaded.graph;
  return { graph, document: saveGraph(graph), root, bigSubnet, nodeCount: Object.keys(graph.nodes).length };
}

type DocumentBuilder = ReturnType<typeof documentBuilder>;

function documentBuilder() {
  const nodes: Record<Path, SavedNode> = {};
  const wires: SavedWire[] = [];

  function add(path: Path, type: string, parms: SavedNode["parms"]): Path {
    nodes[path] = { type, parms };
    return path;
  }

  function connect(from: Path, to: Path, input = 0): void {
    wires.push({ from: { node: from, output: 0 }, to: { node: to, input } });
  }

  /** Fills `parent` with `count` nodes and gives the last one display. */
  function network(parent: Path, count: number): NetworkNodes {
    const sources: Path[] = [];
    const filters: Path[] = [];
    const merges: Path[] = [];
    let remaining = count;

    const source = (): Path => {
      remaining--;
      const path = add(childPath(parent, `source${String(sources.length + 1)}`), SOURCE, { seed: sources.length });
      sources.push(path);
      return path;
    };
    const filter = (input: Path): Path => {
      remaining--;
      const path = add(childPath(parent, `filter${String(filters.length + 1)}`), FILTER, { amount: 1 });
      filters.push(path);
      connect(input, path);
      return path;
    };
    const merge = (inputs: readonly Path[]): Path => {
      remaining--;
      const path = add(childPath(parent, `merge${String(merges.length + 1)}`), MERGE, {});
      merges.push(path);
      inputs.forEach((input, index) => connect(input, path, index));
      return path;
    };
    /** `length` new nodes: filters after `head`, or a source and filters without one. Its nodes, head included. */
    const chain = (head: Path | null, length: number): Path[] => {
      const links = [head ?? source()];
      const filtersToAdd = head === null ? length - 1 : length;
      for (let i = 0; i < filtersToAdd; i++) links.push(filter(links[links.length - 1] as Path));
      return links;
    };

    const groupSize = CHAINS_PER_GROUP * CHAIN_LENGTH + 1;
    let last: Path | null = null;
    while (remaining >= groupSize) {
      const ends: Path[] = [];
      let branchFrom: Path | null = null;
      for (let c = 0; c < CHAINS_PER_GROUP; c++) {
        // Chain 0 continues from the previous Merge; odd chains branch off the chain before.
        const head = c === 0 ? last : c % 2 === 1 ? branchFrom : null;
        const links = chain(head, CHAIN_LENGTH);
        branchFrom = links[FAN_OUT_AT] ?? null;
        ends.push(links[links.length - 1] as Path);
      }
      last = merge(ends);
    }
    if (remaining > 0) {
      const links = chain(last, remaining);
      last = links[links.length - 1] as Path;
    }
    if (last !== null) {
      const lastNode = nodes[last];
      if (lastNode !== undefined) nodes[last] = { ...lastNode, flags: { display: true } };
    }
    return { sources, filters, merges };
  }

  function subnet(parent: Path, name: string): Path {
    return add(childPath(parent, name), SUBNET_TYPE, { inputs: 4, outputs: 1 });
  }

  function document(): GraphDocument {
    return { format: FORMAT_MARKER, version: FORMAT_VERSION, nodes, wires };
  }

  return { network, subnet, document };
}

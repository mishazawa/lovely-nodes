import type { GraphNode } from "./graph.js";
import type { Path } from "./path.js";
import { referenceIndex } from "./reference-index.js";

/** A parm of a node, named by the node's path and the parm's name. */
export type ParmAddress = { readonly path: Path; readonly parm: string };

/** The parms in reference cycles, by node path then parm name; each maps to its cycle. */
export type ReferenceCycles = ReadonlyMap<Path, ReadonlyMap<string, readonly ParmAddress[]>>;

type Nodes = Readonly<Record<Path, GraphNode>>;

// Like the reference index it reads, cached by the node table's identity.
const cache = new WeakMap<Nodes, ReferenceCycles>();

/**
 * Every parm in a parm-to-parm reference cycle (ADR 0023), a self-reference included.
 * A parm's cycle is its strongly connected component in the graph of references (the
 * parms that reach each other through references), sorted by node path, then parm name;
 * every parm of a component gets the same list. Parms that only feed into a cycle, or
 * read from one, are not in it. Broken and above-root references lead nowhere. Linear
 * in the number of references (Tarjan's algorithm, without recursion); cached by the
 * table's identity.
 */
export function referenceCycles(nodes: Nodes): ReferenceCycles {
  const cached = cache.get(nodes);
  if (cached !== undefined) return cached;
  const cycles = findReferenceCycles(nodes);
  cache.set(nodes, cycles);
  return cycles;
}

function findReferenceCycles(nodes: Nodes): ReferenceCycles {
  const { held } = referenceIndex(nodes);

  // Number the parms holding references, then turn each reference into an edge between numbers.
  const parms: ParmAddress[] = [];
  const ids = new Map<Path, Map<string, number>>();
  for (const [path, byParm] of held) {
    const byName = new Map<string, number>();
    for (const parm of byParm.keys()) {
      byName.set(parm, parms.length);
      parms.push({ path, parm });
    }
    ids.set(path, byName);
  }
  const edges: number[][] = parms.map(({ path, parm }) => {
    const targets: number[] = [];
    for (const { target } of held.get(path)?.get(parm) ?? []) {
      if (target === null) continue;
      const id = ids.get(target.node)?.get(target.parm);
      if (id !== undefined) targets.push(id);
    }
    return targets;
  });

  const cycles = new Map<Path, Map<string, readonly ParmAddress[]>>();
  for (const component of stronglyConnectedComponents(edges)) {
    const first = component[0];
    if (first === undefined) continue;
    const isCycle = component.length > 1 || (edges[first] ?? []).includes(first);
    if (!isCycle) continue;
    const cycle = component.map((id) => parms[id]).filter((parm) => parm !== undefined);
    cycle.sort(compareParmAddresses);
    for (const { path, parm } of cycle) {
      let byParm = cycles.get(path);
      if (byParm === undefined) {
        byParm = new Map();
        cycles.set(path, byParm);
      }
      byParm.set(parm, cycle);
    }
  }
  return cycles;
}

function compareParmAddresses(a: ParmAddress, b: ParmAddress): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  if (a.parm !== b.parm) return a.parm < b.parm ? -1 : 1;
  return 0;
}

/**
 * Tarjan's strongly connected components of the graph whose vertex `v` has the edges
 * `edges[v]`, with an explicit stack so long chains don't overflow the call stack.
 */
function stronglyConnectedComponents(edges: readonly (readonly number[])[]): number[][] {
  const count = edges.length;
  const order = new Array<number>(count).fill(-1); // discovery number, -1 when unvisited
  const low = new Array<number>(count).fill(0);
  const onStack = new Array<boolean>(count).fill(false);
  const stack: number[] = [];
  const components: number[][] = [];
  let next = 0;

  for (let root = 0; root < count; root++) {
    if (order[root] !== -1) continue;
    // Each frame is a vertex and the index of the next edge to follow from it.
    const frames: { vertex: number; edge: number }[] = [{ vertex: root, edge: 0 }];
    order[root] = low[root] = next++;
    stack.push(root);
    onStack[root] = true;

    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      if (frame === undefined) break;
      const { vertex } = frame;
      const out = edges[vertex] ?? [];
      if (frame.edge < out.length) {
        const to = out[frame.edge++] ?? -1;
        if (order[to] === -1) {
          order[to] = low[to] = next++;
          stack.push(to);
          onStack[to] = true;
          frames.push({ vertex: to, edge: 0 });
        } else if (onStack[to] === true) {
          low[vertex] = Math.min(low[vertex] ?? 0, order[to] ?? 0);
        }
        continue;
      }
      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent !== undefined) low[parent.vertex] = Math.min(low[parent.vertex] ?? 0, low[vertex] ?? 0);
      if (low[vertex] !== order[vertex]) continue;
      const component: number[] = [];
      for (;;) {
        const member = stack.pop();
        if (member === undefined) break;
        onStack[member] = false;
        component.push(member);
        if (member === vertex) break;
      }
      components.push(component);
    }
  }
  return components;
}

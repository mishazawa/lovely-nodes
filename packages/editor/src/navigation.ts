import {
  ROOT,
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  childPath,
  isSubnet,
  parentOf,
  type Graph,
  type NodeType,
  type NodeTypeRegistry,
  type Path,
  type StoreEvent,
} from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import { EMPTY_SELECTION, type Scene, type Selection } from "./scene.js";
import { selectNode } from "./selection.js";
import type { View } from "./view.js";

/** A view's translate + scale without its network. */
export type ViewTransform = Pick<View, "x" | "y" | "scale">;

/** The translate + scale last used in each network, keyed by network path. */
export type ViewMemory = Readonly<Record<Path, ViewTransform>>;

/**
 * Where the editor is: the current network and the view remembered for every
 * network seen so far (the current one included once it has a view).
 */
export type Navigation = {
  readonly network: Path;
  readonly views: ViewMemory;
};

export const START_NAVIGATION: Navigation = { network: ROOT, views: {} };

/** The outcome of moving to another network: where to go and what to select there. */
export type NetworkMove = {
  readonly network: Path;
  readonly selection: Selection;
};

/** Whether `path` names a network of `graph`: the root or a subnet. */
export function isNetwork(graph: Graph, path: Path): boolean {
  return path === ROOT || isSubnet(graph.nodes[path]);
}

/**
 * Moving from `from` to the network `target`, or null when `target` is not a
 * network or is already current. Going to an ancestor selects the node there
 * that leads back down to `from` (for the parent: the subnet just left, as **U**
 * does); any other move starts with nothing selected.
 */
export function jumpTo(graph: Graph, from: Path, target: Path): NetworkMove | null {
  if (target === from || !isNetwork(graph, target)) return null;
  const child = childTowards(target, from);
  return { network: target, selection: child === null ? EMPTY_SELECTION : selectNode(child) };
}

/** Double-click or **I** on `path`: makes that subnet the current network. Null unless it is a subnet. */
export function enterSubnet(graph: Graph, path: Path): NetworkMove | null {
  if (!isSubnet(graph.nodes[path])) return null;
  return { network: path, selection: EMPTY_SELECTION };
}

/** **U** or the ↑ button: the parent network, with the subnet just left selected. Null at the root. */
export function goUp(graph: Graph, network: Path): NetworkMove | null {
  if (network === ROOT) return null;
  return jumpTo(graph, network, parentOf(network));
}

/**
 * Switches the view to `target`: the current view is remembered under its
 * network, and `target`'s remembered view comes back. `view` is null when
 * `target` has not been seen yet; the caller frames it, as **H** does.
 */
export function switchView(current: View, views: ViewMemory, target: Path): { view: View | null; views: ViewMemory } {
  const remembered = rememberView(views, current);
  const transform = remembered[target];
  return { view: transform === undefined ? null : { network: target, ...transform }, views: remembered };
}

/** `views` with `view`'s translate + scale stored under its network. */
export function rememberView(views: ViewMemory, view: View): ViewMemory {
  const stored = views[view.network];
  if (stored !== undefined && stored.x === view.x && stored.y === view.y && stored.scale === view.scale) return views;
  return { ...views, [view.network]: { x: view.x, y: view.y, scale: view.scale } };
}

/**
 * Keeps the navigation in step with core's events: a rename moves the current
 * network and the remembered views with it; when the current network is gone
 * (an undo removed its subnet, a whole graph was swapped in), it goes up to the
 * nearest network that still exists. Views of deleted networks are kept, so an
 * undo that brings one back restores its view too.
 */
export function followNavigation(navigation: Navigation, events: readonly StoreEvent[], graph: Graph): Navigation {
  let { network, views } = navigation;
  for (const event of events) {
    if (event.type !== "node:renamed") continue;
    // The event lists the node and every descendant, so exact paths are enough.
    const renamed = new Map(event.renames.map(({ from, to }) => [from, to]));
    network = renamed.get(network) ?? network;
    views = renameViews(views, renamed);
  }
  network = nearestNetwork(graph, network);
  if (network === navigation.network && views === navigation.views) return navigation;
  return { network, views };
}

/** `path` if it is a network of `graph`, else its nearest ancestor that is. */
export function nearestNetwork(graph: Graph, path: Path): Path {
  let candidate = path;
  while (!isNetwork(graph, candidate)) candidate = parentOf(candidate);
  return candidate;
}

/** One entry of the path bar: a network from the root down to the current one. */
export type PathBarItem = {
  readonly network: Path;
  /** `/` for the root, else the subnet's name. */
  readonly label: string;
  readonly current: boolean;
};

/** The path bar for `network`: `/`, then each subnet on the way down (`/ › grade › flips`). */
export function pathBarItems(network: Path): PathBarItem[] {
  const items: PathBarItem[] = [{ network: ROOT, label: "/", current: network === ROOT }];
  if (network === ROOT) return items;
  let path: Path = ROOT;
  for (const name of network.slice(1).split("/")) {
    path = childPath(path, name);
    items.push({ network: path, label: name, current: path === network });
  }
  return items;
}

/** The subnet whose body is under `point` (network space), for double-click; null over anything else. */
export function subnetUnder(graph: Graph, scene: Scene, point: Point): Path | null {
  const hit = hitTest(scene, point);
  if (hit === null || hit.kind !== "node") return null;
  return isSubnet(graph.nodes[hit.path]) ? hit.path : null;
}

/**
 * The node types the Tab menu offers in `network`: every type, except that
 * `subnet_input` and `subnet_output` are offered only inside a subnet (ADR 0012).
 */
export function typesOfferedIn(types: NodeTypeRegistry, graph: Graph, network: Path): NodeTypeRegistry {
  if (isSubnet(graph.nodes[network])) return types;
  const offered: Record<string, NodeType> = {};
  for (const [ref, nodeType] of Object.entries(types)) {
    if (ref !== SUBNET_INPUT_TYPE && ref !== SUBNET_OUTPUT_TYPE) offered[ref] = nodeType;
  }
  return offered;
}

/** The child of `ancestor` on the way down to `path`, or null when `ancestor` is not above `path`. */
function childTowards(ancestor: Path, path: Path): Path | null {
  const prefix = ancestor === ROOT ? "/" : `${ancestor}/`;
  if (!path.startsWith(prefix) || path === ancestor) return null;
  const rest = path.slice(prefix.length);
  const slash = rest.indexOf("/");
  return childPath(ancestor, slash === -1 ? rest : rest.slice(0, slash));
}

function renameViews(views: ViewMemory, renamed: ReadonlyMap<Path, Path>): ViewMemory {
  const kept: Record<Path, ViewTransform> = {};
  const moved: Record<Path, ViewTransform> = {};
  let changed = false;
  for (const [path, transform] of Object.entries(views)) {
    const next = renamed.get(path);
    if (next === undefined) {
      kept[path] = transform;
    } else {
      moved[next] = transform;
      changed = true;
    }
  }
  // Moved entries go in last so a rename chain never overwrites one of them.
  return changed ? { ...kept, ...moved } : views;
}

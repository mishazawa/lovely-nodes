import type { Graph } from "./graph.js";
import { parentOf, type Path } from "./path.js";

/** Paths of the nodes directly inside `network`, sorted. */
export function nodesIn(graph: Graph, network: Path): Path[] {
  const paths: Path[] = [];
  for (const path of Object.keys(graph.nodes)) {
    if (parentOf(path) === network) paths.push(path);
  }
  paths.sort();
  return paths;
}

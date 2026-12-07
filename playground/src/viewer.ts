import { ROOT, displayHolder, parentOf, type Graph, type Path } from "@lovely-nodes/core";

/**
 * The compile target of the viewer (ADR 0019, "What the viewer shows"): the
 * display node of the current network. Inside a subnet that is the subnet's
 * display node, whether or not it has a `subnet_output`; undefined when the
 * network has no display node (it is empty, or holds only dots).
 */
export function displayNodeOf(graph: Graph, network: Path): Path | undefined {
  return displayHolder(graph, network);
}

/** The node the command panel names: the shown node when it is not in the root network, else null. */
export function shownNodeCaption(target: Path | undefined): string | null {
  if (target === undefined || parentOf(target) === ROOT) return null;
  return target;
}

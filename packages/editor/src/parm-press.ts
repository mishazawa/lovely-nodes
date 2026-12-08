import { declaredParm, getNodeType, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";

/** A press of a button parm (ADR 0026): which button on which node. Plain data. */
export type ParmPress = {
  readonly path: Path;
  readonly parm: string;
};

/** Told of every press of a button parm; the host does the work (save a cache, reload a file). */
export type ParmPressListener = (press: ParmPress) => void;

/**
 * Why a press of `parm` on the node at `path` is refused, or null when the
 * node's type declares `parm` as a button.
 */
export function parmPressRefusal(graph: Graph, types: NodeTypeRegistry, press: ParmPress): string | null {
  const node = graph.nodes[press.path];
  if (node === undefined) return `No node at ${press.path}`;
  const nodeType = getNodeType(types, node.type);
  // A button inside a multiparm instance counts too (ADR 0029).
  const template = nodeType === undefined ? undefined : declaredParm(nodeType, node.parms, press.parm)?.template;
  if (template?.type !== "button") return `${press.path} has no button ${press.parm}`;
  return null;
}

import { effectiveSource, getNodeType, type Graph, type NodeTypeRegistry, type OutputRef, type Path } from "@lovely-nodes/core";
import { inputCountOf } from "./input-count.js";

/** The streams reaching a node's multi-input, with the input index each arrives at; empty ones left out. */
export function multiInputSources(graph: Graph, types: NodeTypeRegistry, path: Path): { input: number; source: OutputRef }[] {
  const node = graph.nodes[path];
  const nodeType = node === undefined ? undefined : getNodeType(types, node.type);
  if (nodeType?.multiInput === undefined) return [];
  const sources: { input: number; source: OutputRef }[] = [];
  const inputCount = inputCountOf(graph, types, path);
  for (let input = nodeType.inputs.length; input < inputCount; input++) {
    const source = effectiveSource(graph, { node: path, input });
    if (source !== undefined) sources.push({ input, source });
  }
  return sources;
}


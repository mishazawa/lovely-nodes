import { effectiveSource, portsOf, type Graph, type NodeTypeRegistry, type OutputRef, type Path } from "@lovely-nodes/core";
import { inputCountOf } from "./input-count.js";

/** The streams reaching a node's multi-input, with the input index each arrives at; empty ones left out. */
export function multiInputSources(graph: Graph, types: NodeTypeRegistry, path: Path): { input: number; source: OutputRef }[] {
  const node = graph.nodes[path];
  const ports = node === undefined ? undefined : portsOf(node, types);
  if (ports?.multiInput === undefined) return [];
  const sources: { input: number; source: OutputRef }[] = [];
  const inputCount = inputCountOf(graph, types, path);
  for (let input = ports.inputs.length; input < inputCount; input++) {
    const source = effectiveSource(graph, { node: path, input });
    if (source !== undefined) sources.push({ input, source });
  }
  return sources;
}


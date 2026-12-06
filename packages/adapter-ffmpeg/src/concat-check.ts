import { effectiveSource, getNodeType, type Graph, type NodeTypeRegistry, type OutputRef, type Path } from "@lovely-nodes/core";
import type { CompileProblem } from "./compile-result.js";
import { inputCountOf } from "./input-count.js";
import { formatRatio, type StreamLookup, type StreamProperties } from "./stream-properties.js";

/** A check on the compile subgraph once stream properties are known; its problems fail the compile. */
export type CompileCheck = (graph: Graph, types: NodeTypeRegistry, streams: StreamLookup) => CompileProblem[];

/** The property of a stream a check compares, and how it reads in a message. */
type Compared = {
  readonly property: "size" | "sar" | "fps";
  readonly valueOf: (stream: StreamProperties) => string | undefined;
};

const COMPARED: readonly Compared[] = [
  { property: "size", valueOf: (s) => (s.w === undefined || s.h === undefined ? undefined : `${String(s.w)}x${String(s.h)}`) },
  { property: "sar", valueOf: (s) => (s.sar === undefined ? undefined : formatRatio(s.sar)) },
  { property: "fps", valueOf: (s) => (s.fps === undefined ? undefined : String(s.fps)) },
];

/** The streams reaching a node's multi-input, with the input index each arrives at; empty ones left out. */
function multiInputSources(graph: Graph, types: NodeTypeRegistry, path: Path): { input: number; source: OutputRef }[] {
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

/**
 * ffmpeg's `concat` needs every segment in the same size and pixel aspect (and, for a
 * sane result, frame rate). For each of those, the first segment where it is known is
 * the reference; every later segment with a different known value is a problem. Unknown
 * values never are.
 */
export function concatCheck(concatTypes: ReadonlySet<string>): CompileCheck {
  return (graph, types, streams) => {
    const problems: CompileProblem[] = [];
    for (const [path, node] of Object.entries(graph.nodes)) {
      if (!concatTypes.has(node.type) || node.flags.bypass === true) continue;
      const segments = multiInputSources(graph, types, path);
      for (const { property, valueOf } of COMPARED) {
        let reference: { input: number; source: Path; value: string } | undefined;
        for (const { input, source } of segments) {
          const value = valueOf(streams(source));
          if (value === undefined) continue;
          if (reference === undefined) reference = { input, source: source.node, value };
          else if (value !== reference.value) {
            problems.push({ type: "stream-mismatch", path, property, input, source: source.node, value, reference });
          }
        }
      }
    }
    return problems;
  };
}

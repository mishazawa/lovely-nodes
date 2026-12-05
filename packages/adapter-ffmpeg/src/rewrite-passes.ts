import type { Graph, NodeTypeRegistry } from "@lovely-nodes/core";

/** A pure graph-to-graph rewrite run before emit (e.g. transform fusion, later). */
export type RewritePass = (graph: Graph, types: NodeTypeRegistry) => Graph;

/** The ffmpeg adapter's passes, in order. Empty in stage 1. */
export const ffmpegRewritePasses: readonly RewritePass[] = [];

/** Runs each pass on the result of the previous one. */
export function applyRewritePasses(graph: Graph, types: NodeTypeRegistry, passes: readonly RewritePass[]): Graph {
  let result = graph;
  for (const pass of passes) result = pass(result, types);
  return result;
}

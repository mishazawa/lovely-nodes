import { ROOT, parentOf, validate, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { CompileResult } from "./compile-result.js";
import { emitCommand } from "./emit-command.js";
import { ffmpegEmitters, type EmitTable } from "./emit.js";
import { applyRewritePasses, ffmpegRewritePasses, type RewritePass } from "./rewrite-passes.js";
import { upstreamSubgraph } from "./upstream-subgraph.js";

export type CompileOptions = {
  /** Node whose result is compiled; defaults to the root network's display node. */
  readonly target?: Path;
  /** Where the result goes when the target is not a file writer; defaults to `-f null -`. */
  readonly sink?: readonly string[];
};

export type Compile = (graph: Graph, types: NodeTypeRegistry, options?: CompileOptions) => CompileResult;

const DEFAULT_SINK = ["-f", "null", "-"];

function displayNodeOf(graph: Graph, network: Path): Path | undefined {
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (parentOf(path) === network && node.flags.display === true) return path;
  }
  return undefined;
}

/**
 * A compiler over an emit table and rewrite passes. The pipeline: pick the target, take
 * it and everything upstream, `validate` that subgraph (problems elsewhere don't block),
 * run the rewrite passes, then emit.
 */
export function createCompiler(emitters: EmitTable, passes: readonly RewritePass[] = []): Compile {
  return (graph, types, options = {}) => {
    const target = options.target ?? displayNodeOf(graph, ROOT);
    if (target === undefined) return { ok: false, problems: [{ type: "no-target" }] };
    if (graph.nodes[target] === undefined) return { ok: false, problems: [{ type: "path-not-found", path: target }] };

    const upstream = upstreamSubgraph(graph, target);
    if (!upstream.ok) return { ok: false, problems: [{ type: "loop", path: upstream.loop }] };

    const problems = validate(upstream.graph, types);
    if (problems.length > 0) return { ok: false, problems };

    const rewritten = applyRewritePasses(upstream.graph, types, passes);
    return emitCommand(rewritten, types, emitters, target, options.sink ?? DEFAULT_SINK);
  };
}

/**
 * Compiles the graph up to its target into ffmpeg arguments (without the `ffmpeg`
 * program name). Pure and browser-safe.
 */
export const compile: Compile = createCompiler(ffmpegEmitters, ffmpegRewritePasses);

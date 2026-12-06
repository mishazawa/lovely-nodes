import { ROOT, parentOf, validate, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { CompileResult } from "./compile-result.js";
import { concatCheck, type CompileCheck } from "./concat-check.js";
import { emitCommand } from "./emit-command.js";
import { ffmpegEmitters, type EmitTable } from "./emit.js";
import { applyRewritePasses, ffmpegRewritePasses, type RewritePass } from "./rewrite-passes.js";
import { ffmpegStreamRules, inferStreams, type StreamRules } from "./stream-properties.js";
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

/** What a compiler knows besides its emit table and rewrite passes. */
export type CompilerOptions = {
  /** How stream properties follow through each node type; defaults to the ffmpeg adapter's. */
  readonly streamRules?: StreamRules;
  /** Checks run on the rewritten subgraph once stream properties are known; none by default. */
  readonly checks?: readonly CompileCheck[];
};

/** The ffmpeg adapter's checks: concat segments must agree in size, pixel aspect and frame rate. */
export const ffmpegChecks: readonly CompileCheck[] = [concatCheck(new Set(["ffmpeg::concat::v1"]))];

/**
 * A compiler over an emit table and rewrite passes. The pipeline: pick the target, take
 * it and everything upstream, `validate` that subgraph (problems elsewhere don't block),
 * run the rewrite passes, infer stream properties and run the checks, then emit.
 */
export function createCompiler(emitters: EmitTable, passes: readonly RewritePass[] = [], options: CompilerOptions = {}): Compile {
  const streamRules = options.streamRules ?? ffmpegStreamRules;
  const checks = options.checks ?? [];
  return (graph, types, compileOptions = {}) => {
    const target = compileOptions.target ?? displayNodeOf(graph, ROOT);
    if (target === undefined) return { ok: false, problems: [{ type: "no-target" }] };
    if (graph.nodes[target] === undefined) return { ok: false, problems: [{ type: "path-not-found", path: target }] };

    const upstream = upstreamSubgraph(graph, target);
    if (!upstream.ok) return { ok: false, problems: [{ type: "loop", path: upstream.loop }] };

    const problems = validate(upstream.graph, types);
    if (problems.length > 0) return { ok: false, problems };

    const rewritten = applyRewritePasses(upstream.graph, types, passes);
    const streams = inferStreams(rewritten, types, streamRules);
    const checked = checks.flatMap((check) => check(rewritten, types, streams));
    if (checked.length > 0) return { ok: false, problems: checked };

    return emitCommand(rewritten, types, emitters, target, compileOptions.sink ?? DEFAULT_SINK, streams);
  };
}

/**
 * Compiles the graph up to its target into ffmpeg arguments (without the `ffmpeg`
 * program name). Pure and browser-safe.
 */
export const compile: Compile = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { checks: ffmpegChecks });

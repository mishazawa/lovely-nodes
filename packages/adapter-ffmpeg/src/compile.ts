import {
  ROOT,
  flattenSubnets,
  isDot,
  isSubnet,
  parentOf,
  rewrittenPath,
  runRewritePasses,
  sourceThroughSubnets,
  unchangedRewrite,
  validate,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type RewritePass,
  type RewritePassesResult,
} from "@lovely-nodes/core";
import type { CompileResult, FilterSource, SourceMap } from "./compile-result.js";
import { concatCheck, type CompileCheck } from "./concat-check.js";
import { emitCommand } from "./emit-command.js";
import { ffmpegEmitters, type EmitTable } from "./emit.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { separateSequentialBranches } from "./separate-branches.js";
import { ffmpegStreamRules, inferStreams, type StreamRules } from "./stream-properties.js";
import { unsupportedExpressions } from "./unsupported-expressions.js";
import { upstreamSubgraph } from "./upstream-subgraph.js";

export type CompileOptions = {
  /** Node whose result is compiled; defaults to the root network's display node. */
  readonly target?: Path;
  /** Where the result goes when the target is not a file writer; defaults to `-f null -`. */
  readonly sink?: readonly string[];
  /** `false` skips the rewrite passes and compiles the graph as drawn; they run by default. */
  readonly passes?: boolean;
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
 * The output a compile of `target` sends to the sink, as a node of the flattened graph:
 * a subnet or dot compiles what really feeds its output 0 (ADR 0012, 0015), any other
 * target itself. Undefined when a subnet's output or a dot's input leads to nothing.
 */
function compiledOutputOf(graph: Graph, target: Path): OutputRef | undefined {
  const node = graph.nodes[target];
  if (!isSubnet(node) && !isDot(node)) return { node: target, output: 0 };
  return sourceThroughSubnets(graph, { node: target, output: 0 });
}

/** What a compiler knows besides its emit table and rewrite passes. */
export type CompilerOptions = {
  /** How stream properties follow through each node type; defaults to the ffmpeg adapter's. */
  readonly streamRules?: StreamRules;
  /** Checks run on the rewritten subgraph once stream properties are known; none by default. */
  readonly checks?: readonly CompileCheck[];
  /**
   * Node types that read their multi-input one stream after another, and source types
   * that are free to run twice. Segments of a sequential node sharing a generator-only
   * upstream get their own copies of it; sharing a file gives a `split-buffering`
   * warning. Defaults to the ffmpeg adapter's (`concat`, `aconcat`; `testsrc`, `sine`).
   */
  readonly sequential?: ReadonlySet<NodeTypeRef>;
  readonly generators?: ReadonlySet<NodeTypeRef>;
};

/** Nodes that play their inputs one after another, so a shared upstream buffers whole segments. */
export const ffmpegSequentialTypes: ReadonlySet<NodeTypeRef> = new Set(["ffmpeg::concat::v1", "ffmpeg::aconcat::v1"]);

/** lavfi generators: running one twice costs no more than splitting it. */
export const ffmpegGeneratorTypes: ReadonlySet<NodeTypeRef> = new Set(["ffmpeg::testsrc::v1", "ffmpeg::sine::v1"]);

/** The ffmpeg adapter's checks: concat segments must agree in size, pixel aspect and frame rate. */
export const ffmpegChecks: readonly CompileCheck[] = [concatCheck(new Set(["ffmpeg::concat::v1"]))];

/** The source map with each filter of a node a rewrite pass created naming every user node it replaces. */
function withRewriteOrigins(sourceMap: SourceMap, origins: Readonly<Record<Path, readonly Path[]>>): SourceMap {
  const result: Record<string, FilterSource> = {};
  for (const [instance, source] of Object.entries(sourceMap)) {
    const replaced = Object.hasOwn(origins, source.node) ? origins[source.node] : undefined;
    result[instance] = replaced === undefined ? source : { ...source, origins: replaced };
  }
  return result;
}

/**
 * A compiler over an emit table and rewrite passes. The pipeline: pick the target, take
 * it and everything upstream (across subnet boundaries), `validate` that subgraph and
 * report every parm in it holding an expression (problems elsewhere don't block), flatten subnets and remove dots (a subnet or dot
 * target compiles what feeds its output; nested nodes keep their paths), run the rewrite passes until a round
 * changes nothing (skipped with `{ passes: false }`; a runaway pass is a
 * `rewrite-limit` problem; a fused target hands over to its stand-in),
 * infer stream properties and run the checks, give segments of sequential nodes their
 * own generator copies (or warn about a shared file), then emit. The source map names
 * the user nodes behind every fused filter.
 */
export function createCompiler(emitters: EmitTable, passes: readonly RewritePass[] = [], options: CompilerOptions = {}): Compile {
  const streamRules = options.streamRules ?? ffmpegStreamRules;
  const checks = options.checks ?? [];
  const sequential = options.sequential ?? ffmpegSequentialTypes;
  const generators = options.generators ?? ffmpegGeneratorTypes;
  return (graph, types, compileOptions = {}) => {
    const target = compileOptions.target ?? displayNodeOf(graph, ROOT);
    if (target === undefined) return { ok: false, problems: [{ type: "no-target" }] };
    if (graph.nodes[target] === undefined) return { ok: false, problems: [{ type: "path-not-found", path: target }] };

    const upstream = upstreamSubgraph(graph, target);
    if (!upstream.ok) return { ok: false, problems: [{ type: "loop", path: upstream.loop }] };

    // References out of the subgraph resolve against the whole graph (ADR 0023).
    const validated = validate(upstream.graph, types, { references: graph.nodes });
    const problems = [...validated, ...unsupportedExpressions(upstream.graph)];
    if (problems.length > 0) return { ok: false, problems };

    const compiledOutput = compiledOutputOf(upstream.graph, target);
    if (compiledOutput === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };
    const flat = flattenSubnets(upstream.graph, types).graph;

    const ran: RewritePassesResult =
      compileOptions.passes === false ? { ok: true, rewrite: unchangedRewrite(flat) } : runRewritePasses(flat, types, passes);
    if (!ran.ok) return { ok: false, problems: [ran.error] };
    const rewritten = ran.rewrite.graph;
    const rewrittenTarget = rewrittenPath(ran.rewrite, compiledOutput.node);
    if (rewrittenTarget === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };

    const streams = inferStreams(rewritten, types, streamRules);
    const checked = checks.flatMap((check) => check(rewritten, types, streams));
    if (checked.length > 0) return { ok: false, problems: checked };

    const separated = separateSequentialBranches(rewritten, types, {
      sequential,
      generators,
      streamsOf: (subgraph) => (subgraph === rewritten ? streams : inferStreams(subgraph, types, streamRules)),
    });
    const emitStreams = separated.graph === rewritten ? streams : inferStreams(separated.graph, types, streamRules);
    const sink = compileOptions.sink ?? DEFAULT_SINK;
    const emitted = emitCommand(separated.graph, types, emitters, rewrittenTarget, sink, emitStreams, separated.origins, compiledOutput.output);
    if (!emitted.ok) return emitted;
    return { ...emitted, sourceMap: withRewriteOrigins(emitted.sourceMap, ran.rewrite.origins), warnings: separated.warnings };
  };
}

/**
 * Compiles the graph up to its target into ffmpeg arguments (without the `ffmpeg`
 * program name). Pure and browser-safe.
 */
export const compile: Compile = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { checks: ffmpegChecks });

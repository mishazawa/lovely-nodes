import {
  ROOT,
  SUBNET_OUTPUT_TYPE,
  flattenSubnets,
  isDot,
  isSubnet,
  parentOf,
  rewrittenPath,
  runRewritePasses,
  sourceThroughSubnets,
  unchangedRewrite,
  validate,
  wireInto,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type RewritePass,
  type RewritePassesResult,
} from "@lovely-nodes/core";
import type { CompileProblem, CompileResult, CompileWarning, FilterSource, SourceMap } from "./compile-result.js";
import { concatCheck, type CompileCheck } from "./concat-check.js";
import { emitCommand } from "./emit-command.js";
import { ffmpegEmitters, type EmitTable } from "./emit.js";
import { ffmpegRewritePasses } from "./rewrite-passes.js";
import { separateSequentialBranches } from "./separate-branches.js";
import { ffmpegStreamRules, inferStreams, type StreamRules } from "./stream-properties.js";
import { unrollBlocks } from "./unroll-blocks.js";
import { unsupportedExpressions } from "./unsupported-expressions.js";
import { upstreamSubgraph } from "./upstream-subgraph.js";

export type CompileOptions = {
  /** Node whose result is compiled; defaults to the root network's display node. */
  readonly target?: Path | undefined;
  /** Where the result goes when the target is not a file writer; defaults to `-f null -`. */
  readonly sink?: readonly string[] | undefined;
  /** `false` skips the rewrite passes and compiles the graph as drawn; they run by default. */
  readonly passes?: boolean | undefined;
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
 * a subnet or dot compiles what really feeds its output 0 (ADR 0012, 0015), a
 * `subnet_output` (the display node inside a subnet) what is wired into it, any other
 * target itself. Undefined when a subnet's output or a dot's or `subnet_output`'s
 * input leads to nothing.
 */
function compiledOutputOf(graph: Graph, target: Path): OutputRef | undefined {
  const node = graph.nodes[target];
  if (node?.type === SUBNET_OUTPUT_TYPE) {
    const wire = wireInto(graph.wires, { node: target, input: 0 });
    return wire === undefined ? undefined : sourceThroughSubnets(graph, wire.from);
  }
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

/**
 * The source map with each filter of a node a rewrite pass created naming every user node
 * it replaces, once each in chain order (copies of a block's body name the node they copy).
 */
function withRewriteOrigins(
  sourceMap: SourceMap,
  origins: Readonly<Record<Path, readonly Path[]>>,
  userPathOf: (path: Path) => Path,
): SourceMap {
  const result: Record<string, FilterSource> = {};
  for (const [instance, source] of Object.entries(sourceMap)) {
    const replaced = Object.hasOwn(origins, source.node) ? origins[source.node] : undefined;
    result[instance] = replaced === undefined ? source : { ...source, origins: [...new Set(replaced.map(userPathOf))] };
  }
  return result;
}

/** Copies of copies: a node `separateSequentialBranches` copied from a block copy leads to the user's node. */
function composeOrigins(separated: Readonly<Record<Path, Path>>, unrolled: Readonly<Record<Path, Path>>): Record<Path, Path> {
  const result: Record<Path, Path> = { ...unrolled };
  for (const [copy, original] of Object.entries(separated)) result[copy] = unrolled[original] ?? original;
  return result;
}

/** A problem found after unrolling blocks, naming the user's nodes instead of their copies. */
function problemOnUserNodes(problem: CompileProblem, userPathOf: (path: Path) => Path): CompileProblem {
  if (problem.type === "stream-mismatch") {
    return {
      ...problem,
      path: userPathOf(problem.path),
      source: userPathOf(problem.source),
      reference: { ...problem.reference, source: userPathOf(problem.reference.source) },
    };
  }
  if (problem.type === "no-emitter" || problem.type === "misplaced-output" || problem.type === "nothing-to-compile") {
    return { ...problem, path: userPathOf(problem.path) };
  }
  return problem;
}

function warningOnUserNodes(warning: CompileWarning, userPathOf: (path: Path) => Path): CompileWarning {
  return { ...warning, path: userPathOf(warning.path), sources: warning.sources.map(userPathOf) };
}

/**
 * A compiler over an emit table and rewrite passes. The pipeline: pick the target, take
 * it and everything upstream (across subnet boundaries, whole blocks), `validate` that subgraph and
 * report every parm in it holding an expression (problems elsewhere don't block), flatten subnets and remove dots (a subnet or dot
 * target compiles what feeds its output; nested nodes keep their paths), unroll blocks
 * (ADR 0030: each body copied once per iteration, begins and ends removed; problems and
 * the source map name the user's nodes, not the copies), run the rewrite passes until a round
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

    const upstream = upstreamSubgraph(graph, target, types);
    if (!upstream.ok) return { ok: false, problems: [{ type: "loop", path: upstream.loop }] };

    // References out of the subgraph resolve against the whole graph (ADR 0023).
    const validated = validate(upstream.graph, types, { references: graph.nodes });
    const problems = [...validated, ...unsupportedExpressions(upstream.graph)];
    if (problems.length > 0) return { ok: false, problems };

    const compiledOutput = compiledOutputOf(upstream.graph, target);
    if (compiledOutput === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };
    const flat = flattenSubnets(upstream.graph, types).graph;

    const unrolled = unrollBlocks(flat, types, compiledOutput);
    if (!unrolled.ok) return { ok: false, problems: unrolled.problems };
    if (unrolled.target === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };
    const userPathOf = (path: Path): Path => unrolled.origins[path] ?? path;

    const ran: RewritePassesResult =
      compileOptions.passes === false
        ? { ok: true, rewrite: unchangedRewrite(unrolled.graph) }
        : runRewritePasses(unrolled.graph, types, passes);
    if (!ran.ok) return { ok: false, problems: [ran.error] };
    const rewritten = ran.rewrite.graph;
    const rewrittenTarget = rewrittenPath(ran.rewrite, unrolled.target.node);
    if (rewrittenTarget === undefined) return { ok: false, problems: [{ type: "nothing-to-compile", path: target }] };

    const streams = inferStreams(rewritten, types, streamRules);
    const checked = checks.flatMap((check) => check(rewritten, types, streams));
    if (checked.length > 0) return { ok: false, problems: checked.map((problem) => problemOnUserNodes(problem, userPathOf)) };

    const separated = separateSequentialBranches(rewritten, types, {
      sequential,
      generators,
      streamsOf: (subgraph) => (subgraph === rewritten ? streams : inferStreams(subgraph, types, streamRules)),
    });
    const emitStreams = separated.graph === rewritten ? streams : inferStreams(separated.graph, types, streamRules);
    const sink = compileOptions.sink ?? DEFAULT_SINK;
    const origins = composeOrigins(separated.origins, unrolled.origins);
    const emitted = emitCommand(separated.graph, types, emitters, rewrittenTarget, sink, emitStreams, origins, unrolled.target.output);
    if (!emitted.ok) return { ok: false, problems: emitted.problems.map((problem) => problemOnUserNodes(problem, userPathOf)) };
    return {
      ...emitted,
      sourceMap: withRewriteOrigins(emitted.sourceMap, ran.rewrite.origins, userPathOf),
      warnings: separated.warnings.map((warning) => warningOnUserNodes(warning, userPathOf)),
    };
  };
}

/**
 * Compiles the graph up to its target into ffmpeg arguments (without the `ffmpeg`
 * program name). Pure and browser-safe.
 */
export const compile: Compile = createCompiler(ffmpegEmitters, ffmpegRewritePasses, { checks: ffmpegChecks });

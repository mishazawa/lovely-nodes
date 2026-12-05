import {
  ROOT,
  getNodeType,
  nameOf,
  parentOf,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type Path,
} from "@lovely-nodes/core";
import { emitFilter } from "./emit.js";

export type CompileProblem =
  | { readonly type: "no-target" }
  | { readonly type: "path-not-found"; readonly path: Path }
  | { readonly type: "unknown-node-type"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "no-emitter"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "empty-input"; readonly path: Path; readonly input: number }
  | { readonly type: "not-linear"; readonly path: Path }
  | { readonly type: "loop"; readonly path: Path };

export type CompileOptions = {
  /** Node whose output is the result; defaults to the root network's display node. */
  readonly target?: Path;
  /** Where the result goes when the target is not a file writer; defaults to `-f null -`. */
  readonly sink?: readonly string[];
};

export type CompileResult =
  | { readonly ok: true; readonly args: readonly string[] }
  | { readonly ok: false; readonly problems: readonly CompileProblem[] };

const DEFAULT_SINK = ["-f", "null", "-"];

function displayNodeOf(graph: Graph, network: Path): Path | undefined {
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (parentOf(path) === network && node.flags.display === true) return path;
  }
  return undefined;
}

function outputLabel(path: Path, output: number): string {
  return `${nameOf(path)}_o${output}`;
}

type ChainResult = { ok: true; chain: Path[] } | { ok: false; problem: CompileProblem };

/**
 * The target and every node upstream of it, sources first.
 * Stage 1 tracer bullet: only linear chains of nodes with at most one input.
 */
function upstreamChain(graph: Graph, types: NodeTypeRegistry, target: Path): ChainResult {
  const chain: Path[] = [];
  let path: Path | undefined = target;
  while (path !== undefined) {
    if (chain.includes(path)) return { ok: false, problem: { type: "loop", path } };
    const node = graph.nodes[path];
    if (node === undefined) return { ok: false, problem: { type: "path-not-found", path } };
    const nodeType = getNodeType(types, node.type);
    if (nodeType === undefined) return { ok: false, problem: { type: "unknown-node-type", path, nodeType: node.type } };
    if (nodeType.inputs.length > 1) return { ok: false, problem: { type: "not-linear", path } };

    chain.unshift(path);
    if (nodeType.inputs.length === 0) {
      path = undefined;
    } else {
      const current: Path = path;
      const wire = graph.wires.find((w) => w.to.node === current && w.to.input === 0);
      if (wire === undefined) return { ok: false, problem: { type: "empty-input", path, input: 0 } };
      path = wire.from.node;
    }
  }
  return { ok: true, chain };
}

/** Compiles the graph up to its target into ffmpeg arguments (without the `ffmpeg` program name). */
export function compile(graph: Graph, types: NodeTypeRegistry, options: CompileOptions = {}): CompileResult {
  const target = options.target ?? displayNodeOf(graph, ROOT);
  if (target === undefined) return { ok: false, problems: [{ type: "no-target" }] };

  const upstream = upstreamChain(graph, types, target);
  if (!upstream.ok) return { ok: false, problems: [upstream.problem] };

  const filters: string[] = [];
  let previousLabel: string | undefined;
  for (const path of upstream.chain) {
    const node = graph.nodes[path];
    if (node === undefined) return { ok: false, problems: [{ type: "path-not-found", path }] };
    const filter = emitFilter(node.type, node.parms);
    if (filter === undefined) return { ok: false, problems: [{ type: "no-emitter", path, nodeType: node.type }] };
    const label = outputLabel(path, 0);
    const input = previousLabel === undefined ? "" : `[${previousLabel}]`;
    filters.push(`${input}${filter}[${label}]`);
    previousLabel = label;
  }

  return {
    ok: true,
    args: ["-filter_complex", filters.join(";"), "-map", `[${outputLabel(target, 0)}]`, ...(options.sink ?? DEFAULT_SINK)],
  };
}

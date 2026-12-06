import type { Graph } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { composeRewrites, unchangedRewrite, type Rewrite } from "./rewrite.js";

/**
 * An adapter's rewrite rule (ADR 0011): pure, and it must shrink the graph or leave it
 * alone. A pass that finds nothing to do returns the same graph object it was given.
 */
export type RewritePass = {
  /** Names the pass in a `rewrite-limit` problem. */
  readonly name: string;
  readonly run: (graph: Graph, types: NodeTypeRegistry) => Rewrite;
};

/** The passes still changed the graph after `rounds` full rounds; `pass` is the first that changed it in the last. */
export type RewriteLimitError = { readonly type: "rewrite-limit"; readonly pass: string; readonly rounds: number };

export type RewritePassesResult =
  | { readonly ok: true; readonly rewrite: Rewrite }
  | { readonly ok: false; readonly error: RewriteLimitError };

/** Enough rounds for any real graph; a pass still changing things after this many is a runaway. */
export const DEFAULT_REWRITE_ROUNDS = 100;

/**
 * Runs `passes` in order, round after round, until a whole round returns the same graph
 * object it started with. The result composes every pass's rewrite, so its origins lead
 * from the final graph's new nodes back to nodes of `graph`. A loop, not recursion: a
 * runaway pass becomes a `rewrite-limit` error after `maxRounds` rounds.
 */
export function runRewritePasses(
  graph: Graph,
  types: NodeTypeRegistry,
  passes: readonly RewritePass[],
  maxRounds: number = DEFAULT_REWRITE_ROUNDS,
): RewritePassesResult {
  let current = unchangedRewrite(graph);
  for (let round = 1; round <= maxRounds; round++) {
    let firstChange: string | undefined;
    for (const pass of passes) {
      const result = pass.run(current.graph, types);
      if (result.graph === current.graph) continue;
      current = composeRewrites(current, result);
      firstChange ??= pass.name;
    }
    if (firstChange === undefined) return { ok: true, rewrite: current };
    if (round === maxRounds) return { ok: false, error: { type: "rewrite-limit", pass: firstChange, rounds: maxRounds } };
  }
  return { ok: true, rewrite: current };
}

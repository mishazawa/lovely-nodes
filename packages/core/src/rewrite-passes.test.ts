import { describe, expect, it } from "vitest";
import { findChains } from "./find-chains.js";
import type { GraphNode } from "./graph.js";
import { createRegistry } from "./node-type.js";
import { replaceChain } from "./replace-chain.js";
import { composeRewrites, rewrittenPath, unchangedRewrite, type Rewrite } from "./rewrite.js";
import { runRewritePasses, type RewritePass } from "./rewrite-passes.js";
import { graphOf, isFold, linear, node, wire } from "./test/chain-graphs.js";

const types = createRegistry([]);

/** Folds the first two nodes of the first chain longer than one into a single `fold`: one node fewer per call. */
function pairFolding(calls: { count: number }): RewritePass {
  return {
    name: "pair",
    run: (graph) => {
      calls.count++;
      const chain = findChains(graph, isFold).find((found) => found.length > 1);
      if (chain === undefined) return unchangedRewrite(graph);
      return replaceChain(graph, chain.slice(0, 2), [node("fold")]);
    },
  };
}

/** Folds every chain of `from` nodes longer than `minLength` into one `to` node. */
function chainFolding(name: string, from: string, to: string, minLength = 1): RewritePass {
  return {
    name,
    run: (graph) => {
      let rewrite: Rewrite = unchangedRewrite(graph);
      const isFrom = (graphNode: GraphNode): boolean => graphNode.type === from;
      for (const chain of findChains(graph, isFrom)) {
        if (chain.length <= minLength) continue;
        rewrite = composeRewrites(rewrite, replaceChain(rewrite.graph, chain, [node(to)]));
      }
      return rewrite;
    },
  };
}

describe("runRewritePasses", () => {
  it("returns the same graph with no passes", () => {
    const graph = linear(2);
    const result = runRewritePasses(graph, types, []);
    expect(result).toEqual({ ok: true, rewrite: unchangedRewrite(graph) });
    if (result.ok) expect(result.rewrite.graph).toBe(graph);
  });

  it("repeats a pass that shrinks the graph until a round leaves it alone", () => {
    const calls = { count: 0 };
    const result = runRewritePasses(linear(3), types, [pairFolding(calls)]);
    expect(calls.count).toBe(3);
    if (!result.ok) throw new Error("expected the passes to settle");
    expect(result.rewrite.graph).toEqual(graphOf({ "/src": node("src"), "/f1_fused": node("fold") }, [wire("/src", "/f1_fused")]));
    expect(result.rewrite.origins).toEqual({ "/f1_fused": ["/f1", "/f2", "/f3"] });
    expect(rewrittenPath(result.rewrite, "/f3")).toBe("/f1_fused");
  });

  it("turns a pass that never settles into a rewrite-limit error naming it", () => {
    let calls = 0;
    const settled: RewritePass = { name: "settled", run: (graph) => unchangedRewrite(graph) };
    const runaway: RewritePass = {
      name: "runaway",
      run: (graph) => {
        calls++;
        return unchangedRewrite({ ...graph });
      },
    };
    const result = runRewritePasses(linear(1), types, [settled, runaway], 5);
    expect(result).toEqual({ ok: false, error: { type: "rewrite-limit", pass: "runaway", rounds: 5 } });
    expect(calls).toBe(5);
  });

  it("composes origins across passes back to the graph's own nodes", () => {
    const graph = graphOf(
      { "/src": node("src"), "/a1": node("a"), "/a2": node("a"), "/b1": node("b"), "/out": node("out") },
      [wire("/src", "/a1"), wire("/a1", "/a2"), wire("/a2", "/b1"), wire("/b1", "/out")],
    );
    const passes = [chainFolding("a-to-b", "a", "b"), chainFolding("b-to-c", "b", "c")];
    const result = runRewritePasses(graph, types, passes);
    if (!result.ok) throw new Error("expected the passes to settle");
    expect(result.rewrite.graph).toEqual(
      graphOf({ "/src": node("src"), "/a1_fused": node("c"), "/out": node("out") }, [wire("/src", "/a1_fused"), wire("/a1_fused", "/out")]),
    );
    expect(result.rewrite.origins).toEqual({ "/a1_fused": ["/a1", "/a2", "/b1"] });
    expect(rewrittenPath(result.rewrite, "/b1")).toBe("/a1_fused");
  });

  it("follows the target through a chain that folds to nothing after an earlier fusion", () => {
    const dropAll: RewritePass = {
      name: "drop",
      run: (graph) => {
        let rewrite: Rewrite = unchangedRewrite(graph);
        for (const chain of findChains(graph, (graphNode) => graphNode.type === "mid")) {
          rewrite = composeRewrites(rewrite, replaceChain(rewrite.graph, chain, []));
        }
        return rewrite;
      },
    };
    const result = runRewritePasses(linear(2), types, [chainFolding("fuse", "fold", "mid"), dropAll]);
    if (!result.ok) throw new Error("expected the passes to settle");
    expect(result.rewrite.graph).toEqual(graphOf({ "/src": node("src") }, []));
    expect(result.rewrite.origins).toEqual({});
    expect(rewrittenPath(result.rewrite, "/f2")).toBe("/src");
  });
});

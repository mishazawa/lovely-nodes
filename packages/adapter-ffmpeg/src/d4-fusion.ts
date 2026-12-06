import {
  composeRewrites,
  findChains,
  replaceChain,
  unchangedRewrite,
  type Chain,
  type Graph,
  type GraphNode,
  type Rewrite,
  type RewritePass,
} from "@lovely-nodes/core";
import { d4Of, encodeD4, foldD4 } from "./d4.js";

/**
 * Transform fusion (ARCHITECTURE "Reference case: transform fusion", map ticket #58):
 * every maximal chain of `hflip`, `vflip` and `transpose` (no `passthrough`; bypassed
 * ones fold as the identity) becomes the minimal filters for its D4 state. Scale, crop,
 * any other node, a branch and `passthrough` are barriers. A chain already written as
 * its minimal filters is left alone, so a second run changes nothing (the same graph).
 * So is a chain with nothing wired into it: only bypassed nodes pass `validate` unfed,
 * they already forward nothing, and removing them would leave a gap in a multi-input.
 */
export const d4FusionPass: RewritePass = {
  name: "d4-fusion",
  run: fuseD4Chains,
};

function fuseD4Chains(graph: Graph): Rewrite {
  let rewrite = unchangedRewrite(graph);
  for (const chain of findChains(graph, (node) => d4Of(node) !== undefined)) {
    if (!isFed(graph, chain)) continue;
    const nodes: GraphNode[] = [];
    for (const path of chain) {
      const node = graph.nodes[path];
      if (node !== undefined) nodes.push(node);
    }
    const state = foldD4(nodes);
    const minimal = state === undefined ? undefined : encodeD4(state);
    if (minimal === undefined || isWrittenAs(nodes, minimal)) continue;
    rewrite = composeRewrites(rewrite, replaceChain(rewrite.graph, chain, minimal));
  }
  return rewrite;
}

function isFed(graph: Graph, chain: Chain): boolean {
  const first = chain[0];
  return graph.wires.some((wire) => wire.to.node === first && wire.to.input === 0);
}

/** True when `nodes` already are `minimal`: same types and directions, none bypassed. */
function isWrittenAs(nodes: readonly GraphNode[], minimal: readonly GraphNode[]): boolean {
  if (nodes.length !== minimal.length) return false;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const wanted = minimal[index];
    if (node === undefined || wanted === undefined) return false;
    if (node.flags.bypass === true || node.type !== wanted.type) return false;
    if (node.parms["dir"] !== wanted.parms["dir"]) return false;
  }
  return true;
}

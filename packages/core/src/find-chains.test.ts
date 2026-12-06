import { describe, expect, it } from "vitest";
import { findChains } from "./find-chains.js";
import type { GraphNode } from "./graph.js";
import { graphOf, isFold, linear, node, wire } from "./test/chain-graphs.js";

describe("findChains", () => {
  it("finds a linear chain as one maximal chain, upstream first", () => {
    expect(findChains(linear(3), isFold)).toEqual([["/f1", "/f2", "/f3"]]);
  });

  it("splits chains at a node that is not foldable", () => {
    const graph = graphOf(
      { "/src": node("src"), "/f1": node("fold"), "/mid": node("other"), "/f2": node("fold"), "/f3": node("fold") },
      [wire("/src", "/f1"), wire("/f1", "/mid"), wire("/mid", "/f2"), wire("/f2", "/f3")],
    );
    expect(findChains(graph, isFold)).toEqual([["/f1"], ["/f2", "/f3"]]);
  });

  it("ends a chain at a node with several consumers; each branch starts its own", () => {
    const graph = graphOf(
      { "/src": node("src"), "/f1": node("fold"), "/f2": node("fold"), "/f3": node("fold"), "/f4": node("fold") },
      [wire("/src", "/f1"), wire("/f1", "/f2"), wire("/f2", "/f3"), wire("/f2", "/f4")],
    );
    expect(findChains(graph, isFold)).toEqual([["/f1", "/f2"], ["/f3"], ["/f4"]]);
  });

  it("lets the compile target, which has no consumer, end a chain", () => {
    // The compile subgraph holds only the target and its upstream, so the target `/f2` has no consumer.
    expect(findChains(linear(2), isFold)).toEqual([["/f1", "/f2"]]);
    const withConsumer = graphOf(
      { "/src": node("src"), "/f1": node("fold"), "/f2": node("fold"), "/out": node("out") },
      [wire("/src", "/f1"), wire("/f1", "/f2"), wire("/f2", "/out")],
    );
    expect(findChains(withConsumer, isFold)).toEqual([["/f1", "/f2"]]);
  });

  it("gives the predicate the whole node, so flags such as bypass decide", () => {
    const graph = graphOf(
      { "/src": node("src"), "/f1": node("fold"), "/b": node("other", { bypass: true }), "/f2": node("fold", { bypass: true }) },
      [wire("/src", "/f1"), wire("/f1", "/b"), wire("/b", "/f2")],
    );
    const bypassFolds = (graphNode: GraphNode): boolean => isFold(graphNode) || graphNode.flags.bypass === true;
    expect(findChains(graph, bypassFolds)).toEqual([["/f1", "/b", "/f2"]]);
    const activeOnly = (graphNode: GraphNode): boolean => isFold(graphNode) && graphNode.flags.bypass !== true;
    expect(findChains(graph, activeOnly)).toEqual([["/f1"]]);
  });

  it("keeps a node with a wire on another input or output out of chains", () => {
    const graph = graphOf(
      { "/src": node("src"), "/f1": node("fold"), "/f2": node("fold"), "/f3": node("fold") },
      [wire("/src", "/f1"), wire("/f1", "/f2"), wire("/src", "/f2", 1), wire("/f2", "/f3")],
    );
    expect(findChains(graph, isFold)).toEqual([["/f1"], ["/f3"]]);
  });

  it("does not link through a consumer's input other than 0", () => {
    const graph = graphOf({ "/src": node("src"), "/f1": node("fold"), "/f2": node("fold") }, [wire("/src", "/f1"), wire("/f1", "/f2", 1)]);
    expect(findChains(graph, isFold)).toEqual([["/f1"]]);
  });

  it("finds nothing when nothing is foldable", () => {
    expect(findChains(linear(2), () => false)).toEqual([]);
  });
});

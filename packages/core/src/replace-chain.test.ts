import { describe, expect, it } from "vitest";
import { replaceChain } from "./replace-chain.js";
import { rewrittenPath } from "./rewrite.js";
import { graphOf, linear, node, wire } from "./test/chain-graphs.js";

/** `src → f1 → f2 → f3 → out`. */
function chainIntoOut() {
  const base = linear(3);
  return graphOf({ ...base.nodes, "/out": node("out") }, [...base.wires, wire("/f3", "/out")]);
}

const CHAIN = ["/f1", "/f2", "/f3"];

describe("replaceChain", () => {
  it("folds a chain to nothing: the feeder takes its consumers and its place", () => {
    const graph = chainIntoOut();
    const result = replaceChain(graph, CHAIN, []);
    expect(result.graph).toEqual(graphOf({ "/src": node("src"), "/out": node("out") }, [wire("/src", "/out")]));
    expect(result.origins).toEqual({});
    expect(result.replacedBy).toEqual({ "/f3": "/src" });
  });

  it("replaces a chain with one node named after its first node, with the chain as origins", () => {
    const result = replaceChain(chainIntoOut(), CHAIN, [node("fused")]);
    expect(result.graph).toEqual(
      graphOf({ "/src": node("src"), "/out": node("out"), "/f1_fused": node("fused") }, [wire("/src", "/f1_fused"), wire("/f1_fused", "/out")]),
    );
    expect(result.origins).toEqual({ "/f1_fused": CHAIN });
    expect(result.replacedBy).toEqual({ "/f3": "/f1_fused" });
  });

  it("replaces a chain with two nodes wired in order", () => {
    const result = replaceChain(chainIntoOut(), CHAIN, [node("a"), node("b")]);
    expect(result.graph.nodes["/f1_fused"]).toEqual(node("a"));
    expect(result.graph.nodes["/f1_fused1"]).toEqual(node("b"));
    expect(result.graph.wires).toEqual([wire("/src", "/f1_fused"), wire("/f1_fused", "/f1_fused1"), wire("/f1_fused1", "/out")]);
    expect(result.origins).toEqual({ "/f1_fused": CHAIN, "/f1_fused1": CHAIN });
    expect(result.replacedBy).toEqual({ "/f3": "/f1_fused1" });
  });

  it("reconnects into a multi-input at the same index, for any number of new nodes", () => {
    const base = linear(2);
    const graph = graphOf({ ...base.nodes, "/a": node("src"), "/b": node("src"), "/mix": node("mix") }, [
      ...base.wires,
      wire("/a", "/mix", 0),
      wire("/f2", "/mix", 1),
      wire("/b", "/mix", 2),
    ]);
    for (const newNodes of [[], [node("x")], [node("x"), node("y")]]) {
      const result = replaceChain(graph, ["/f1", "/f2"], newNodes);
      const into = result.graph.wires.filter((w) => w.to.node === "/mix");
      const standIn = result.replacedBy["/f2"];
      expect(into).toEqual([wire("/a", "/mix", 0), wire(standIn ?? "", "/mix", 1), wire("/b", "/mix", 2)]);
    }
  });

  it("hands the target over when the chain ends at it", () => {
    const graph = linear(3);
    const fused = replaceChain(graph, CHAIN, [node("fused")]);
    expect(rewrittenPath(fused, "/f3")).toBe("/f1_fused");
    const folded = replaceChain(graph, CHAIN, []);
    expect(folded.graph).toEqual(graphOf({ "/src": node("src") }, []));
    expect(rewrittenPath(folded, "/f3")).toBe("/src");
  });

  it("leaves consumers unwired when a chain with nothing feeding it folds to nothing", () => {
    const graph = graphOf({ "/f1": node("fold"), "/out": node("out") }, [wire("/f1", "/out")]);
    const result = replaceChain(graph, ["/f1"], []);
    expect(result.graph).toEqual(graphOf({ "/out": node("out") }, []));
    expect(rewrittenPath(result, "/f1")).toBeUndefined();
  });

  it("never takes a name already in the graph", () => {
    const base = linear(1);
    const graph = graphOf({ ...base.nodes, "/f1_fused": node("user") }, base.wires);
    const result = replaceChain(graph, ["/f1"], [node("fused")]);
    expect(result.graph.nodes["/f1_fused"]).toEqual(node("user"));
    expect(result.graph.nodes["/f1_fused1"]).toEqual(node("fused"));
  });

  it("names a node fused again after the user node it started from", () => {
    const graph = graphOf({ "/src": node("src"), "/f1_fused": node("fold"), "/f2": node("fold") }, [wire("/src", "/f1_fused"), wire("/f1_fused", "/f2")]);
    const result = replaceChain(graph, ["/f1_fused", "/f2"], [node("fused")]);
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/f1_fused", "/src"]);
  });

  it("places new nodes in the chain's network", () => {
    const graph = graphOf({ "/net": node("subnet"), "/net/src": node("src"), "/net/f1": node("fold") }, [wire("/net/src", "/net/f1")]);
    const result = replaceChain(graph, ["/net/f1"], [node("fused")]);
    expect(result.origins).toEqual({ "/net/f1_fused": ["/net/f1"] });
  });

  it("does not change its input graph", () => {
    const graph = chainIntoOut();
    const before: unknown = JSON.parse(JSON.stringify(graph));
    replaceChain(graph, CHAIN, [node("fused")]);
    expect(graph).toEqual(before);
  });

  it("returns the same graph object for an empty chain or a missing node", () => {
    const graph = chainIntoOut();
    expect(replaceChain(graph, [], []).graph).toBe(graph);
    expect(replaceChain(graph, ["/f1", "/nope"], []).graph).toBe(graph);
  });
});

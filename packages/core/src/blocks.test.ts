import { describe, expect, it } from "vitest";
import { blockLinkOf, blocksOf } from "./blocks.js";
import { createRegistry } from "./node-type.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { BEGIN, END, FILTER, META, VIDEO, blockGraph, blockNode, blockTypes, blockWire } from "./test/block-types.js";

const types = createRegistry([...coreNodeTypes, ...blockTypes]);
const subnetNode = { type: SUBNET_TYPE, parms: { inputs: 1, outputs: 1 }, flags: {} };

describe("blockLinkOf", () => {
  const graph = blockGraph({
    "/end1": blockNode(END),
    "/video": blockNode(VIDEO),
    "/net": subnetNode,
    "/net/end2": blockNode(END),
    "/ok": blockNode(BEGIN, { block: "../end1" }),
    "/meta": blockNode(META, { block: "/end1" }),
    "/expr": blockNode(BEGIN, { block: { expr: "(ch ../x/y)" } }),
    "/empty": blockNode(BEGIN),
    "/gone": blockNode(BEGIN, { block: "../end9" }),
    "/high": blockNode(BEGIN, { block: "../../end1" }),
    "/notend": blockNode(BEGIN, { block: "../video" }),
    "/far": blockNode(BEGIN, { block: "../net/end2" }),
  });

  it("gives the end a begin or meta names in its own network", () => {
    expect(blockLinkOf(graph.nodes, types, "/ok")).toEqual({ ok: true, parm: "block", end: "/end1" });
    expect(blockLinkOf(graph.nodes, types, "/meta")).toEqual({ ok: true, parm: "block", end: "/end1" });
  });

  it("says why a link names no end of the holder's network", () => {
    expect(blockLinkOf(graph.nodes, types, "/expr")).toEqual({ ok: false, parm: "block", reason: "expression", target: null });
    expect(blockLinkOf(graph.nodes, types, "/empty")).toEqual({ ok: false, parm: "block", reason: "empty", target: null });
    expect(blockLinkOf(graph.nodes, types, "/gone")).toEqual({ ok: false, parm: "block", reason: "no-node", target: "/end9" });
    expect(blockLinkOf(graph.nodes, types, "/high")).toEqual({ ok: false, parm: "block", reason: "no-node", target: null });
    expect(blockLinkOf(graph.nodes, types, "/notend")).toEqual({ ok: false, parm: "block", reason: "not-end", target: "/video" });
    expect(blockLinkOf(graph.nodes, types, "/far")).toEqual({ ok: false, parm: "block", reason: "other-network", target: "/net/end2" });
  });

  it("is undefined for a node that is not a begin or meta", () => {
    expect(blockLinkOf(graph.nodes, types, "/end1")).toBeUndefined();
    expect(blockLinkOf(graph.nodes, types, "/video")).toBeUndefined();
    expect(blockLinkOf(graph.nodes, types, "/missing")).toBeUndefined();
  });
});

describe("blocksOf", () => {
  it("gives each block's begin, metas and body: nodes the begin or a meta reaches that reach the end", () => {
    // src → begin → a → b → end → after; meta → b; side hangs off a; feed (outside) → b.
    const graph = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/meta": blockNode(META, { block: "../end" }),
        "/a": blockNode(FILTER),
        "/b": blockNode(FILTER),
        "/side": blockNode(FILTER),
        "/feed": blockNode(VIDEO),
        "/end": blockNode(END),
        "/after": blockNode(FILTER),
      },
      [
        blockWire("/src", "/begin"),
        blockWire("/begin", "/a"),
        blockWire("/a", "/b"),
        blockWire("/meta", "/b", 1),
        blockWire("/a", "/side"),
        blockWire("/b", "/end"),
        blockWire("/end", "/after"),
      ],
    );
    expect(blocksOf(graph, "/", types)).toEqual([{ end: "/end", begin: "/begin", metas: ["/meta"], body: ["/a", "/b"] }]);
  });

  it("lists blocks by end path, nested and parallel ones each once, only for the network asked", () => {
    const graph = blockGraph(
      {
        "/outer_begin": blockNode(BEGIN, { block: "../outer_end" }),
        "/inner_begin": blockNode(BEGIN, { block: "../inner_end" }),
        "/inner_end": blockNode(END),
        "/outer_end": blockNode(END),
        "/net": subnetNode,
        "/net/b": blockNode(BEGIN, { block: "../e" }),
        "/net/e": blockNode(END),
      },
      [
        blockWire("/outer_begin", "/inner_begin"),
        blockWire("/inner_begin", "/inner_end"),
        blockWire("/inner_end", "/outer_end"),
        blockWire("/net/b", "/net/e"),
      ],
    );
    expect(blocksOf(graph, "/", types)).toEqual([
      { end: "/inner_end", begin: "/inner_begin", metas: [], body: [] },
      { end: "/outer_end", begin: "/outer_begin", metas: [], body: ["/inner_begin", "/inner_end"] },
    ]);
    expect(blocksOf(graph, "/net", types)).toEqual([{ end: "/net/e", begin: "/net/b", metas: [], body: [] }]);
  });

  it("leaves out an end that no begin or several begins name", () => {
    const graph = blockGraph({
      "/lonely": blockNode(END),
      "/twice": blockNode(END),
      "/b1": blockNode(BEGIN, { block: "../twice" }),
      "/b2": blockNode(BEGIN, { block: "/twice" }),
      "/m": blockNode(META, { block: "../lonely" }),
    });
    expect(blocksOf(graph, "/", types)).toEqual([]);
  });

  it("lists a meta that does not reach the end among the metas, its nodes outside the body", () => {
    // src → begin → a → end; unwired has no wire; aside → x, which does not reach the end.
    const graph = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/unwired": blockNode(META, { block: "../end" }),
        "/aside": blockNode(META, { block: "../end" }),
        "/a": blockNode(FILTER),
        "/x": blockNode(FILTER),
        "/end": blockNode(END),
      },
      [blockWire("/src", "/begin"), blockWire("/begin", "/a"), blockWire("/a", "/end"), blockWire("/aside", "/x", 1)],
    );
    expect(blocksOf(graph, "/", types)).toEqual([{ end: "/end", begin: "/begin", metas: ["/aside", "/unwired"], body: ["/a"] }]);
  });

  it("gives an empty body when the begin does not reach the end", () => {
    const graph = blockGraph({ "/b": blockNode(BEGIN, { block: "../e" }), "/e": blockNode(END), "/x": blockNode(FILTER) }, [
      blockWire("/b", "/x"),
    ]);
    expect(blocksOf(graph, "/", types)).toEqual([{ end: "/e", begin: "/b", metas: [], body: [] }]);
  });
});

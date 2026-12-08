import { describe, expect, it } from "vitest";
import type { Graph, GraphNode } from "./graph.js";
import { createRegistry } from "./node-type.js";
import type { Problem } from "./problem.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { BEGIN, END, FILTER, META, VIDEO, blockGraph, blockNode, blockTypes, blockWire } from "./test/block-types.js";
import { validate } from "./validate.js";

// `validate` on `node` parms and blocks (ADR 0030).

const LINKER = "test::linker::v1";
const AUDIO = "test::audio::v1";
const types = createRegistry([
  ...coreNodeTypes,
  ...blockTypes,
  { type: AUDIO, inputs: [], outputs: [{ type: "audio" }], parms: [] },
  {
    type: LINKER,
    inputs: [],
    outputs: [],
    parms: [
      { name: "target", type: "node", default: "" },
      { name: "label", type: "string", default: "" },
    ],
  },
]);

function linker(parms: Record<string, GraphNode["parms"][string]>): GraphNode {
  return { type: LINKER, parms: { target: "", label: "", ...parms }, flags: {} };
}

function problemsOfType(graph: Graph, type: Problem["type"]): Problem[] {
  return validate(graph, types).filter((problem) => problem.type === type);
}

describe("validate: broken-node-path", () => {
  it("reports a non-empty plain path that names no node or climbs above the root", () => {
    const graph = blockGraph({
      "/ok": linker({ target: "../ok" }),
      "/gone": linker({ target: "../nothing" }),
      "/high": linker({ target: "../../x" }),
      "/root": linker({ target: "/" }),
    });
    expect(problemsOfType(graph, "broken-node-path")).toEqual([
      { type: "broken-node-path", path: "/gone", parm: "target", value: "../nothing", target: "/nothing", reason: "no-node" },
      { type: "broken-node-path", path: "/high", parm: "target", value: "../../x", target: null, reason: "above-root" },
      { type: "broken-node-path", path: "/root", parm: "target", value: "/", target: "/", reason: "no-node" },
    ]);
  });

  it("checks no empty path, expression, string parm or node of unknown type", () => {
    const graph = blockGraph({
      "/empty": linker({}),
      "/expr": linker({ target: { expr: "nowhere" } }),
      "/text": linker({ label: "../nothing" }),
      "/ghost": { type: "test::gone::v1", parms: { target: "../nothing" }, flags: {} },
    });
    expect(problemsOfType(graph, "broken-node-path")).toEqual([]);
  });

  it("resolves paths against the references table when one is given", () => {
    const whole = blockGraph({ "/a": linker({ target: "../b" }), "/b": linker({}) });
    const part = blockGraph({ "/a": whole.nodes["/a"] as GraphNode });
    expect(validate(part, types, { references: whole.nodes })).toEqual([]);
    expect(validate(part, types).map((problem) => problem.type)).toEqual(["broken-node-path"]);
  });
});

describe("validate: blocks", () => {
  it("finds nothing wrong in a well-formed block", () => {
    const graph = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/meta": blockNode(META, { block: "../end" }),
        "/body": blockNode(FILTER),
        "/end": blockNode(END),
      },
      [blockWire("/src", "/begin"), blockWire("/begin", "/body"), blockWire("/meta", "/body", 1), blockWire("/body", "/end")],
    );
    expect(validate(graph, types)).toEqual([]);
  });

  it("reports block-link for each way a link can fail, and no broken-node-path for it", () => {
    const subnet = { type: SUBNET_TYPE, parms: { inputs: 1, outputs: 1 }, flags: {} };
    const graph = blockGraph({
      "/e": blockNode(END),
      "/v": blockNode(VIDEO),
      "/net": subnet,
      "/net/e2": blockNode(END),
      "/a_expr": blockNode(META, { block: { expr: "../e" } }),
      "/b_empty": blockNode(META),
      "/c_gone": blockNode(META, { block: "../nothing" }),
      "/d_high": blockNode(META, { block: "../../e" }),
      "/f_notend": blockNode(META, { block: "../v" }),
      "/g_far": blockNode(META, { block: "../net/e2" }),
    });
    expect(validate(graph, types).filter((problem) => problem.type === "block-link" || problem.type === "broken-node-path")).toEqual([
      { type: "block-link", path: "/a_expr", parm: "block", target: null, reason: "expression" },
      { type: "block-link", path: "/b_empty", parm: "block", target: null, reason: "empty" },
      { type: "block-link", path: "/c_gone", parm: "block", target: "/nothing", reason: "no-node" },
      { type: "block-link", path: "/d_high", parm: "block", target: null, reason: "no-node" },
      { type: "block-link", path: "/f_notend", parm: "block", target: "/v", reason: "not-end" },
      { type: "block-link", path: "/g_far", parm: "block", target: "/net/e2", reason: "other-network" },
    ]);
  });

  it("reports block-begin-count on an end no begin or several begins name; metas do not count", () => {
    const graph = blockGraph(
      {
        "/lonely": blockNode(END),
        "/m": blockNode(META, { block: "../lonely" }),
        "/twice": blockNode(END),
        "/b1": blockNode(BEGIN, { block: "../twice" }),
        "/b2": blockNode(BEGIN, { block: "/twice" }),
      },
      [blockWire("/m", "/lonely"), blockWire("/b1", "/twice")],
    );
    expect(problemsOfType(graph, "block-begin-count")).toEqual([
      { type: "block-begin-count", path: "/lonely", count: 0 },
      { type: "block-begin-count", path: "/twice", count: 2 },
    ]);
  });

  it("counts only begins of the end's own network", () => {
    const graph = blockGraph({
      "/net": { type: SUBNET_TYPE, parms: { inputs: 1, outputs: 1 }, flags: {} },
      "/net/b": blockNode(BEGIN, { block: "../../e" }),
      "/e": blockNode(END),
    });
    expect(validate(graph, types).filter((problem) => problem.type.startsWith("block-"))).toEqual([
      { type: "block-begin-count", path: "/e", count: 0 },
      { type: "block-link", path: "/net/b", parm: "block", target: "/e", reason: "other-network" },
    ]);
  });

  it("reports block-order on a begin that does not reach its end", () => {
    const graph = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/end": blockNode(END),
      },
      // The end feeds the begin: the wrong way round.
      [blockWire("/src", "/end"), blockWire("/end", "/begin")],
    );
    expect(problemsOfType(graph, "block-order")).toEqual([{ type: "block-order", path: "/begin", end: "/end" }]);
  });

  it("reports nothing on a meta that does not reach its end: the body may read it by path", () => {
    const graph = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/unwired": blockNode(META, { block: "../end" }),
        "/aside": blockNode(META, { block: "../end" }),
        "/x": blockNode(FILTER),
        "/end": blockNode(END),
      },
      // /unwired has no wire out; /aside feeds /x, which does not reach the end.
      [blockWire("/src", "/begin"), blockWire("/begin", "/end"), blockWire("/src", "/x"), blockWire("/aside", "/x", 1)],
    );
    expect(validate(graph, types)).toEqual([]);
  });

  it("checks no order against an end that is only in the references table", () => {
    const whole = blockGraph(
      { "/src": blockNode(VIDEO), "/begin": blockNode(BEGIN, { block: "../end" }), "/end": blockNode(END) },
      [blockWire("/src", "/begin"), blockWire("/begin", "/end")],
    );
    const part = blockGraph({ "/src": blockNode(VIDEO), "/begin": blockNode(BEGIN, { block: "../end" }) }, [blockWire("/src", "/begin")]);
    expect(validate(part, types, { references: whole.nodes })).toEqual([]);
  });
});

describe("validate: begin and end forward the type reaching their input 0", () => {
  const graph = (source: string): Graph =>
    blockGraph(
      {
        "/src": blockNode(source),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/body": blockNode(FILTER),
        "/end": blockNode(END),
        "/after": blockNode(FILTER),
      },
      [blockWire("/src", "/begin"), blockWire("/begin", "/body"), blockWire("/body", "/end"), blockWire("/end", "/after")],
    );

  it("a * output takes the type of what feeds the node", () => {
    expect(validate(graph(VIDEO), types)).toEqual([]);
  });

  it("a mismatch shows on the consumer, with the forwarded type", () => {
    expect(validate(graph(AUDIO), types)).toEqual([
      {
        type: "port-type-mismatch",
        path: "/body",
        input: 0,
        from: { node: "/begin", output: 0 },
        portType: "audio",
        accepts: ["video"],
      },
    ]);
  });
});

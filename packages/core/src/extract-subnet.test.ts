import { describe, expect, it } from "vitest";
import { applyTransaction } from "./apply-transaction.js";
import { collapseIntoSubnetCommands } from "./collapse-into-subnet.js";
import { extractSubnetCommands } from "./extract-subnet.js";
import type { Graph } from "./graph.js";
import { createRegistry } from "./node-type.js";
import type { Path } from "./path.js";
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { BEGIN, END, VIDEO, blockGraph, blockNode, blockTypes, blockWire } from "./test/block-types.js";
import { validate } from "./validate.js";
import { FILTER, MERGE, SRC, build, connect, create, displayed, types, wireText } from "./test/subnet-graphs.js";

function extract(graph: Graph, path: Path) {
  const plan = extractSubnetCommands(graph, types, path);
  if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
  const result = applyTransaction(graph, plan.commands, types);
  if (!result.ok) throw new Error(`transaction refused: ${result.error.type}`);
  return { plan, result, graph: result.graph };
}

function collapsed(graph: Graph, paths: readonly Path[]): { graph: Graph; subnet: Path } {
  const plan = collapseIntoSubnetCommands(graph, types, paths);
  if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
  const result = applyTransaction(graph, plan.commands, types);
  if (!result.ok) throw new Error(`transaction refused: ${result.error.type}`);
  return { graph: result.graph, subnet: plan.subnet };
}

function expectExtractRestores(graph: Graph, paths: readonly Path[]) {
  const { graph: inSubnet, subnet } = collapsed(graph, paths);
  expect(extract(inSubnet, subnet).graph).toEqual(graph);
}

function boundary(type: string, name: string, parent: string, parm: "input" | "output", value: number) {
  return { type: "node/create" as const, nodeType: type, parent, name, parms: { [parm]: value } };
}

/**
 * Root: s1, s2 (s1 holds display), net (subnet), out. s1 → net.0, s2 → net.1, net.0 → out.
 * /net: in1 (input 1), in2 (input 2), f fed by in1, m merging in2 and f, o (output 1) fed by m.
 */
function wiredSubnet(): Graph {
  return build([
    create(SRC, "s1"),
    create(SRC, "s2"),
    create(SUBNET_TYPE, "net"),
    create(FILTER, "out"),
    boundary(SUBNET_INPUT_TYPE, "in1", "/net", "input", 1),
    boundary(SUBNET_INPUT_TYPE, "in2", "/net", "input", 2),
    create(FILTER, "f", "/net"),
    create(MERGE, "m", "/net"),
    boundary(SUBNET_OUTPUT_TYPE, "o", "/net", "output", 1),
    connect("/s1", "/net", 0),
    connect("/s2", "/net", 1),
    connect("/net", "/out"),
    connect("/net/in1", "/net/f"),
    connect("/net/in2", "/net/m", 0),
    connect("/net/f", "/net/m", 1),
    connect("/net/m", "/net/o"),
  ]);
}

describe("extractSubnetCommands", () => {
  it("moves the children out and wires them straight to the outside", () => {
    const { plan, graph } = extract(wiredSubnet(), "/net");
    expect(plan.ok && plan.extracted).toEqual(["/f", "/m"]);
    expect(Object.keys(graph.nodes).sort()).toEqual(["/f", "/m", "/out", "/s1", "/s2"]);
    expect(wireText(graph)).toEqual(["/s1.0 → /f.0", "/s2.0 → /m.0", "/f.0 → /m.1", "/m.0 → /out.0"]);
    expect(displayed(graph)).toEqual(["/s1"]);
  });

  it("drops a wire from an unwired subnet input and closes up the multi-input", () => {
    const graph = build([{ type: "wire/disconnect", to: { node: "/net", input: 1 } }], wiredSubnet());
    expect(wireText(extract(graph, "/net").graph)).toEqual(["/s1.0 → /f.0", "/f.0 → /m.0", "/m.0 → /out.0"]);
  });

  it("suffixes a child whose name is taken outside and wires the suffixed path", () => {
    const graph = build([create(FILTER, "f")], wiredSubnet());
    const { plan, graph: extracted } = extract(graph, "/net");
    expect(plan.ok && plan.extracted).toEqual(["/f1", "/m"]);
    expect(wireText(extracted)).toContain("/s1.0 → /f1.0");
    expect(wireText(extracted)).toContain("/f1.0 → /m.1");
  });

  it("wires a subnet input passed straight to an output from outer source to outer consumer", () => {
    const graph = build([
      create(SRC, "src"),
      create(SUBNET_TYPE, "net"),
      create(FILTER, "out"),
      boundary(SUBNET_INPUT_TYPE, "in1", "/net", "input", 1),
      boundary(SUBNET_OUTPUT_TYPE, "o", "/net", "output", 1),
      connect("/src", "/net"),
      connect("/net", "/out"),
      connect("/net/in1", "/net/o"),
    ]);
    const { graph: extracted } = extract(graph, "/net");
    expect(Object.keys(extracted.nodes).sort()).toEqual(["/out", "/src"]);
    expect(wireText(extracted)).toEqual(["/src.0 → /out.0"]);
  });

  it("falls back to the inner display node for output 1, and moves nested subnets whole", () => {
    const graph = build([
      create(SUBNET_TYPE, "net"),
      create(FILTER, "out"),
      create(SRC, "v", "/net"),
      create(SUBNET_TYPE, "deep", "/net"),
      create(SRC, "x", "/net/deep"),
      connect("/net", "/out"),
    ]);
    const { graph: extracted } = extract(graph, "/net");
    expect(wireText(extracted)).toEqual(["/v.0 → /out.0"]);
    expect(extracted.nodes["/deep/x"]).toBeDefined();
  });

  it("gives display to the subnet's inner display node when the subnet held it", () => {
    const graph = build([
      create(SRC, "src"),
      create(SUBNET_TYPE, "net"),
      create(SRC, "a", "/net"),
      create(SRC, "b", "/net"),
      { type: "flag/set", path: "/net/b", flag: "display", value: true },
      { type: "flag/set", path: "/net", flag: "display", value: true },
    ]);
    expect(displayed(extract(graph, "/net").graph)).toEqual(["/b"]);
  });

  it("is undone by the transaction's inverse", () => {
    const graph = wiredSubnet();
    const { result } = extract(graph, "/net");
    const undone = applyTransaction(result.graph, result.inverse, types);
    expect(undone.ok && undone.graph).toEqual(graph);
  });

  it("restores the graph before each collapse", () => {
    const chain = build([
      create(SRC, "src"),
      create(FILTER, "a"),
      create(FILTER, "b"),
      create(FILTER, "out"),
      connect("/src", "/a"),
      connect("/a", "/b"),
      connect("/b", "/out"),
    ]);
    expectExtractRestores(chain, ["/a", "/b"]);
    expectExtractRestores(build([{ type: "flag/set", path: "/a", flag: "display", value: true }], chain), ["/a", "/b"]);

    const shared = build([
      create(SRC, "src"),
      create(FILTER, "a"),
      create(FILTER, "b"),
      create(FILTER, "x"),
      create(FILTER, "y"),
      connect("/src", "/a"),
      connect("/src", "/b"),
      connect("/a", "/x"),
      connect("/b", "/y"),
    ]);
    expectExtractRestores(shared, ["/a", "/b"]);

    const fiveCommands = [create(MERGE, "m"), create(FILTER, "out"), connect("/m", "/out")];
    for (let index = 1; index <= 5; index++) {
      fiveCommands.push(create(SRC, `s${String(index)}`), connect(`/s${String(index)}`, "/m", index - 1));
    }
    expectExtractRestores(build(fiveCommands), ["/m"]);

    const multi = build([
      create(MERGE, "m"),
      create(SRC, "s1"),
      create(SRC, "s2"),
      create(SRC, "s3"),
      create(FILTER, "a"),
      connect("/s2", "/a"),
      connect("/s1", "/m", 0),
      connect("/a", "/m", 1),
      connect("/s3", "/m", 2),
    ]);
    expectExtractRestores(multi, ["/a"]);
    expectExtractRestores(multi, ["/s1", "/s3"]);
  });

  it("refuses a missing path or a node that is not a subnet, as a result", () => {
    const graph = wiredSubnet();
    expect(extractSubnetCommands(graph, types, "/nope")).toEqual({ ok: false, error: { type: "path-not-found", path: "/nope" } });
    expect(extractSubnetCommands(graph, types, "/out")).toEqual({ ok: false, error: { type: "not-a-subnet", path: "/out" } });
  });
});

describe("extractSubnetCommands and blocks (ADR 0029)", () => {
  it("extracts a subnet holding a whole block, its links still naming the end", () => {
    const blockRegistry = createRegistry([...coreNodeTypes, ...blockTypes]);
    const graph = blockGraph(
      {
        "/net": { type: SUBNET_TYPE, parms: { inputs: 1, outputs: 1 }, flags: { display: true } },
        "/net/src": blockNode(VIDEO),
        "/net/begin": blockNode(BEGIN, { block: "/net/end" }),
        "/net/end": blockNode(END),
        "/end": blockNode(VIDEO),
      },
      [blockWire("/net/src", "/net/begin"), blockWire("/net/begin", "/net/end")],
    );
    const plan = extractSubnetCommands(graph, blockRegistry, "/net");
    if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
    const result = applyTransaction(graph, plan.commands, blockRegistry);
    if (!result.ok) throw new Error(`transaction refused: ${result.error.type}`);
    // `end` was taken outside, so the end arrives as `end1`; the absolute link follows it.
    expect(result.graph.nodes["/begin"]?.parms["block"]).toBe("/end1");
    expect(validate(result.graph, blockRegistry).filter((problem) => problem.type.startsWith("block-"))).toEqual([]);
  });
});

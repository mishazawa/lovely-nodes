import { describe, expect, it } from "vitest";
import { applyTransaction } from "./apply-transaction.js";
import { collapseIntoSubnetCommands, type CollapseOptions } from "./collapse-into-subnet.js";
import type { Graph } from "./graph.js";
import { createRegistry } from "./node-type.js";
import type { Path } from "./path.js";
import type { PlanError } from "./plan-result.js";
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { BEGIN, END, FILTER as BLOCK_FILTER, META, VIDEO, blockGraph, blockNode, blockTypes, blockWire } from "./test/block-types.js";
import { FILTER, MERGE, SRC, build, connect, create, displayed, types, wireText } from "./test/subnet-graphs.js";
import { validate } from "./validate.js";

function collapse(graph: Graph, paths: readonly Path[], options?: CollapseOptions) {
  const plan = collapseIntoSubnetCommands(graph, types, paths, options);
  if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
  const result = applyTransaction(graph, plan.commands, types);
  if (!result.ok) throw new Error(`transaction refused: ${result.error.type}`);
  return { plan, result, graph: result.graph };
}

function planError(graph: Graph, paths: readonly Path[]): PlanError {
  const plan = collapseIntoSubnetCommands(graph, types, paths);
  if (plan.ok) throw new Error("expected an error");
  return plan.error;
}

function expectInverseRestores(graph: Graph, paths: readonly Path[]) {
  const { result } = collapse(graph, paths);
  const undone = applyTransaction(result.graph, result.inverse, types);
  if (!undone.ok) throw new Error(`inverse refused: ${undone.error.type}`);
  expect(undone.graph).toEqual(graph);
}

/** src (display) → a → b → out. */
function chain(): Graph {
  return build([
    create(SRC, "src"),
    create(FILTER, "a"),
    create(FILTER, "b"),
    create(FILTER, "out"),
    connect("/src", "/a"),
    connect("/a", "/b"),
    connect("/b", "/out"),
  ]);
}

/** src (display) feeds a and b; a → x, b → y. */
function sharedSource(): Graph {
  return build([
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
}

/** s1 … s5 into the multi-input of m, in order; m → out. */
function fiveSources(): Graph {
  const commands = [create(MERGE, "m"), create(FILTER, "out"), connect("/m", "/out")];
  for (let index = 1; index <= 5; index++) {
    commands.push(create(SRC, `s${String(index)}`), connect(`/s${String(index)}`, "/m", index - 1));
  }
  return build(commands);
}

/** s1 → m.0, s2 → a → m.1, s3 → m.2; m is a merge outside every selection. */
function multiConsumer(): Graph {
  return build([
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
}

describe("collapseIntoSubnetCommands", () => {
  it("collapses a chain: one input, one output, wired through boundary nodes", () => {
    const { plan, graph } = collapse(chain(), ["/a", "/b"]);
    expect(plan.ok && plan.subnet).toBe("/subnet1");
    expect(graph.nodes["/subnet1"]).toEqual({ type: SUBNET_TYPE, parms: { inputs: 4, outputs: 1 }, flags: {} });
    expect(graph.nodes["/subnet1/subnet_input1"]).toEqual({ type: SUBNET_INPUT_TYPE, parms: { input: 1 }, flags: {} });
    expect(graph.nodes["/subnet1/subnet_output1"]).toEqual({ type: SUBNET_OUTPUT_TYPE, parms: { output: 1 }, flags: {} });
    expect(Object.keys(graph.nodes).sort()).toEqual([
      "/out",
      "/src",
      "/subnet1",
      "/subnet1/a",
      "/subnet1/b",
      "/subnet1/subnet_input1",
      "/subnet1/subnet_output1",
    ]);
    expect(wireText(graph).sort()).toEqual([
      "/src.0 → /subnet1.0",
      "/subnet1.0 → /out.0",
      "/subnet1/a.0 → /subnet1/b.0",
      "/subnet1/b.0 → /subnet1/subnet_output1.0",
      "/subnet1/subnet_input1.0 → /subnet1/a.0",
    ]);
    // Outside the display stays on src; inside it goes to b, which feeds output 1.
    expect(displayed(graph)).toEqual(["/src", "/subnet1/b"]);
    expect(validate(graph, types)).toEqual(validate(chain(), types));
  });

  it("gives one source feeding two selected nodes a single input", () => {
    const { graph } = collapse(sharedSource(), ["/a", "/b"]);
    expect(graph.nodes["/subnet1"]?.parms).toEqual({ inputs: 4, outputs: 2 });
    const inputs = Object.keys(graph.nodes).filter((path) => graph.nodes[path]?.type === SUBNET_INPUT_TYPE);
    expect(inputs).toEqual(["/subnet1/subnet_input1"]);
    expect(wireText(graph)).toContain("/subnet1/subnet_input1.0 → /subnet1/a.0");
    expect(wireText(graph)).toContain("/subnet1/subnet_input1.0 → /subnet1/b.0");
    expect(wireText(graph)).toContain("/src.0 → /subnet1.0");
  });

  it("gives two selected nodes read outside two outputs, numbered by path", () => {
    const { graph } = collapse(sharedSource(), ["/a", "/b"]);
    expect(graph.nodes["/subnet1/subnet_output1"]?.parms).toEqual({ output: 1 });
    expect(graph.nodes["/subnet1/subnet_output2"]?.parms).toEqual({ output: 2 });
    expect(wireText(graph)).toEqual(
      expect.arrayContaining([
        "/subnet1/a.0 → /subnet1/subnet_output1.0",
        "/subnet1/b.0 → /subnet1/subnet_output2.0",
        "/subnet1.0 → /x.0",
        "/subnet1.1 → /y.0",
      ]),
    );
  });

  it("grows the subnet past 4 inputs for 5 sources, numbered by path", () => {
    const { graph } = collapse(fiveSources(), ["/m"]);
    expect(graph.nodes["/subnet1"]?.parms).toEqual({ inputs: 5, outputs: 1 });
    for (let index = 1; index <= 5; index++) {
      const input = `/subnet1/subnet_input${String(index)}`;
      expect(graph.nodes[input]?.parms).toEqual({ input: index });
      expect(wireText(graph)).toContain(`/s${String(index)}.0 → /subnet1.${String(index - 1)}`);
      expect(wireText(graph)).toContain(`${input}.0 → /subnet1/m.${String(index - 1)}`);
    }
  });

  it("numbers inputs by the ordering callback when given", () => {
    const rightToLeft: CollapseOptions = { compareSources: (a, b) => (a.node < b.node ? 1 : a.node > b.node ? -1 : 0) };
    const { graph } = collapse(fiveSources(), ["/m"], rightToLeft);
    expect(wireText(graph)).toContain("/s5.0 → /subnet1.0");
    expect(wireText(graph)).toContain("/s1.0 → /subnet1.4");
    // The multi-input keeps its order: s1 still comes first, now through input 5.
    expect(wireText(graph)).toContain("/subnet1/subnet_input5.0 → /subnet1/m.0");
  });

  it("keeps the index of a wire into a multi-input outside", () => {
    const { graph } = collapse(multiConsumer(), ["/a"]);
    expect(wireText(graph)).toEqual(
      expect.arrayContaining(["/s1.0 → /m.0", "/subnet1.0 → /m.1", "/s3.0 → /m.2", "/s2.0 → /subnet1.0"]),
    );
  });

  it("keeps the order of a multi-input outside when two of its wires come from the selection", () => {
    const { graph } = collapse(multiConsumer(), ["/s1", "/s3"]);
    expect(graph.nodes["/subnet1"]?.parms).toEqual({ inputs: 4, outputs: 2 });
    expect(wireText(graph)).toEqual(
      expect.arrayContaining(["/subnet1.0 → /m.0", "/a.0 → /m.1", "/subnet1.1 → /m.2"]),
    );
  });

  it("moves display with the selection: the subnet takes it outside, the node keeps it inside", () => {
    const graph = build([{ type: "flag/set", path: "/a", flag: "display", value: true }], chain());
    const collapsed = collapse(graph, ["/a", "/b"]).graph;
    expect(displayed(collapsed)).toEqual(["/subnet1", "/subnet1/a"]);
    const onB = build([{ type: "flag/set", path: "/b", flag: "display", value: true }], chain());
    expect(displayed(collapse(onB, ["/a", "/b"]).graph)).toEqual(["/subnet1", "/subnet1/b"]);
  });

  it("names the subnet after the taken ones and collapses subnets with their contents", () => {
    const graph = build([create(SUBNET_TYPE, "subnet1"), create(SRC, "inner", "/subnet1"), create(SRC, "lone")]);
    const { plan, graph: collapsed } = collapse(graph, ["/subnet1", "/lone"]);
    expect(plan.ok && plan.subnet).toBe("/subnet2");
    expect(collapsed.nodes["/subnet2/subnet1/inner"]).toBeDefined();
    expect(collapsed.nodes["/subnet2"]?.parms).toEqual({ inputs: 4, outputs: 1 });
  });

  it("collapses inside a subnet", () => {
    const graph = build([create(SUBNET_TYPE, "net"), create(SRC, "v", "/net"), create(FILTER, "f", "/net"), connect("/net/v", "/net/f")]);
    const { graph: collapsed } = collapse(graph, ["/net/f"]);
    expect(wireText(collapsed)).toContain("/net/v.0 → /net/subnet1.0");
    expect(wireText(collapsed)).toContain("/net/subnet1/subnet_input1.0 → /net/subnet1/f.0");
  });

  it("is undone by the transaction's inverse", () => {
    expectInverseRestores(chain(), ["/a", "/b"]);
    expectInverseRestores(sharedSource(), ["/a", "/b"]);
    expectInverseRestores(fiveSources(), ["/m"]);
    expectInverseRestores(multiConsumer(), ["/a"]);
    expectInverseRestores(multiConsumer(), ["/s1", "/s3"]);
    expectInverseRestores(build([{ type: "flag/set", path: "/b", flag: "display", value: true }], chain()), ["/a", "/b"]);
  });

  it("refuses what it cannot collapse, as a result", () => {
    expect(planError(chain(), [])).toEqual({ type: "empty-selection" });
    expect(planError(chain(), ["/a", "/nope"])).toEqual({ type: "path-not-found", path: "/nope" });
    const nested = build([create(SUBNET_TYPE, "net"), create(SRC, "v", "/net"), create(SUBNET_INPUT_TYPE, "in", "/net")]);
    expect(planError(nested, ["/net", "/net/v"])).toEqual({ type: "different-networks", paths: ["/net", "/net/v"] });
    expect(planError(nested, ["/net/in"])).toEqual({ type: "boundary-node-selected", path: "/net/in" });
    // src → a → b → out with only a and out selected: b would read the subnet and feed it.
    expect(planError(chain(), ["/a", "/out"])).toEqual({ type: "collapse-would-loop", path: "/b" });
  });
});

describe("collapseIntoSubnetCommands and blocks (ADR 0030)", () => {
  const blockRegistry = createRegistry([...coreNodeTypes, ...blockTypes]);
  // src → begin → body → end → after; meta → body.
  const graph = blockGraph(
    {
      "/src": blockNode(VIDEO),
      "/begin": blockNode(BEGIN, { block: "../end" }),
      "/meta": blockNode(META, { block: "../end" }),
      "/body": blockNode(BLOCK_FILTER),
      "/end": blockNode(END),
      "/after": blockNode(BLOCK_FILTER),
    },
    [
      blockWire("/src", "/begin"),
      blockWire("/begin", "/body"),
      blockWire("/meta", "/body", 1),
      blockWire("/body", "/end"),
      blockWire("/end", "/after"),
    ],
  );

  it("refuses a selection holding a begin or meta without its end, or the end without them", () => {
    const plan = (paths: readonly Path[]) => collapseIntoSubnetCommands(graph, blockRegistry, paths);
    expect(plan(["/begin", "/body"])).toEqual({ ok: false, error: { type: "splits-block", path: "/begin", end: "/end" } });
    expect(plan(["/body", "/end"])).toEqual({ ok: false, error: { type: "splits-block", path: "/begin", end: "/end" } });
    expect(plan(["/begin", "/body", "/end"])).toEqual({ ok: false, error: { type: "splits-block", path: "/meta", end: "/end" } });
  });

  it("keeps a meta that does not reach the end with its block", () => {
    const unwired = blockGraph(
      {
        "/src": blockNode(VIDEO),
        "/begin": blockNode(BEGIN, { block: "../end" }),
        "/meta": blockNode(META, { block: "../end" }),
        "/end": blockNode(END),
      },
      [blockWire("/src", "/begin"), blockWire("/begin", "/end")],
    );
    const plan = (paths: readonly Path[]) => collapseIntoSubnetCommands(unwired, blockRegistry, paths);
    expect(plan(["/begin", "/end"])).toEqual({ ok: false, error: { type: "splits-block", path: "/meta", end: "/end" } });
    expect(plan(["/meta"])).toEqual({ ok: false, error: { type: "splits-block", path: "/meta", end: "/end" } });
    expect(plan(["/begin", "/meta", "/end"]).ok).toBe(true);
  });

  it("collapses a whole block, or only its body, keeping the links valid", () => {
    for (const paths of [["/begin", "/meta", "/body", "/end"], ["/body"], ["/src"], ["/after"]]) {
      const plan = collapseIntoSubnetCommands(graph, blockRegistry, paths);
      if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
      const result = applyTransaction(graph, plan.commands, blockRegistry);
      if (!result.ok) throw new Error(`transaction refused: ${result.error.type}`);
      expect(validate(result.graph, blockRegistry).filter((problem) => problem.type.startsWith("block-"))).toEqual([]);
    }
  });
});

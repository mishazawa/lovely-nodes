// For-Each loops in the cook (ADR 0021): the body runs once per iteration with that
// iteration's begin and metadata, results are gathered, and an unchanged loop is all
// cache hits.
import type { Graph, GraphNode, NodeTypeRef, ParmValue, Wire } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { positions, type Geometry } from "../geometry/index.js";
import { OPERATIONS, type Operation } from "../operations/index.js";
import { EMPTY_COOK_CACHE, cook } from "./cook.js";

const refOf = (name: string): NodeTypeRef => `t::${name}`;

/** Every operation run, by node type name. */
let runs: string[] = [];

const counted: readonly Operation[] = OPERATIONS.map((operation) => ({
  ...operation,
  run: (inputs, parms) => {
    runs.push(operation.declaration.name);
    return operation.run(inputs, parms);
  },
}));

function operationOf(ref: NodeTypeRef): Operation | undefined {
  return counted.find((operation) => refOf(operation.declaration.name) === ref);
}

type NodeSpec = readonly [type: string, parms?: Readonly<Record<string, ParmValue>>];

/** A graph of top-level nodes; wires as `from → to:input`. */
function graphOf(nodes: Readonly<Record<string, NodeSpec>>, wires: readonly (readonly [string, string, number])[]): Graph {
  const built: Record<string, GraphNode> = {};
  for (const [name, [type, parms = {}]] of Object.entries(nodes)) built[`/${name}`] = { type: refOf(type), parms, flags: {} };
  const wired: Wire[] = wires.map(([from, to, input]) => ({ from: { node: `/${from}`, output: 0 }, to: { node: `/${to}`, input } }));
  return { nodes: built, wires: wired };
}

function ys(geometry: Geometry | undefined): number[] {
  const values = geometry === undefined ? [] : Array.from(positions(geometry).values);
  return values.filter((_, i) => i % 3 === 1).map((y) => Math.round(y * 100) / 100);
}

function xs(geometry: Geometry | undefined): number[] {
  const values = geometry === undefined ? [] : Array.from(positions(geometry).values);
  return values.filter((_, i) => i % 3 === 0).map((x) => Math.round(x * 100) / 100);
}

/** Box → For-Each primitive, each piece moved up by its iteration (read with detail() in a parm expression) → merged. */
const forEachPrimitive = (endParms: Readonly<Record<string, ParmValue>> = {}) =>
  graphOf(
    {
      box: ["box"],
      begin: ["block_begin", { blockpath: "../end", method: "piece" }],
      meta: ["block_meta", { blockpath: "../end" }],
      move: ["xform", { ty: { expr: 'detail("../meta", "iteration", 0)' } }],
      end: ["block_end", { itermethod: "pieces", method: "merge", class: "primitive", ...endParms }],
    },
    [
      ["box", "begin", 0],
      ["begin", "move", 0],
      ["move", "end", 0],
    ],
  );

/** Box → moved +1 in X Iterations times, each iteration starting from the last one's result. */
const feedbackLoop = (iterations: number) =>
  graphOf(
    {
      box: ["box"],
      begin: ["block_begin", { blockpath: "../end", method: "feedback" }],
      move: ["xform", { tx: 1 }],
      end: ["block_end", { itermethod: "count", method: "feedback", iterations }],
    },
    [
      ["box", "begin", 0],
      ["begin", "move", 0],
      ["move", "end", 0],
    ],
  );

describe("For-Each loops", () => {
  it("runs the body once per piece, each iteration with its own metadata, and merges the results", () => {
    const result = cook(forEachPrimitive(), "/end", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems).toEqual([]);
    expect(result.geometry?.primitives.count).toBe(6);
    expect(result.geometry?.points.count).toBe(24);
    // Piece i is moved up by i: its lowest point is at -0.5 + i or 0.5 + i.
    const lowest = Array.from({ length: 6 }, (_, piece) => Math.min(...ys(result.geometry).slice(piece * 4, piece * 4 + 4)) - piece);
    expect(lowest.every((y) => y === -0.5 || y === 0.5)).toBe(true);
  });

  it("feeds each iteration's result into the next", () => {
    const result = cook(feedbackLoop(3), "/end", EMPTY_COOK_CACHE, operationOf);
    expect(Math.min(...xs(result.geometry))).toBe(2.5);
    expect(cook(feedbackLoop(0), "/end", EMPTY_COOK_CACHE, operationOf).geometry?.points.count).toBe(8);
  });

  it("cooks an unchanged loop from the cache, and only the new iteration when one is added", () => {
    const three = feedbackLoop(3);
    const first = cook(three, "/end", EMPTY_COOK_CACHE, operationOf);
    runs = [];
    const again = cook(three, "/end", first.cache, operationOf);
    expect(runs).toEqual([]);
    expect(again.geometry).toBe(first.geometry);
    // The same nodes but the end, one iteration more: iterations 0 to 2 are hits, the fourth runs the body once.
    const four: Graph = { ...three, nodes: { ...three.nodes, "/end": { ...(three.nodes["/end"] as GraphNode), parms: { itermethod: "count", method: "feedback", iterations: 4 } } } };
    runs = [];
    const added = cook(four, "/end", first.cache, operationOf);
    expect(runs).toEqual(["xform"]);
    expect(Math.min(...xs(added.geometry))).toBe(3.5);
  });

  it("reads the metadata through a wire in a wrangle", () => {
    const graph = graphOf(
      {
        box: ["box"],
        begin: ["block_begin", { blockpath: "../end", method: "input" }],
        meta: ["block_meta", { blockpath: "../end" }],
        lift: ["attribwrangle", { class: "points", snippet: '@P.y += detail(1, "value");' }],
        end: ["block_end", { itermethod: "count", method: "merge", iterations: 2, startvalue: 10, increment: 5 }],
      },
      [
        ["box", "begin", 0],
        ["begin", "lift", 0],
        ["meta", "lift", 1],
        ["lift", "end", 0],
      ],
    );
    const result = cook(graph, "/end", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems).toEqual([]);
    expect(new Set(ys(result.geometry))).toEqual(new Set([9.5, 10.5, 14.5, 15.5]));
  });

  it("shows the first iteration when a body node is cooked from outside the loop, or Single Pass's", () => {
    const inside = cook(forEachPrimitive(), "/move", EMPTY_COOK_CACHE, operationOf);
    expect(inside.geometry?.primitives.count).toBe(1);
    const single = cook(forEachPrimitive({ dosinglepass: true, singlepass: 3 }), "/move", EMPTY_COOK_CACHE, operationOf);
    expect(Math.min(...ys(single.geometry))).toBeGreaterThanOrEqual(2.5);
    const ended = cook(forEachPrimitive({ dosinglepass: true, singlepass: 3 }), "/end", EMPTY_COOK_CACHE, operationOf);
    expect(ended.geometry?.primitives.count).toBe(1);
  });

  it("runs nested loops, each inner loop again in every outer iteration", () => {
    const graph = graphOf(
      {
        box: ["box"],
        outerbegin: ["block_begin", { blockpath: "../outerend", method: "feedback" }],
        innerbegin: ["block_begin", { blockpath: "../innerend", method: "feedback" }],
        move: ["xform", { tx: 1 }],
        innerend: ["block_end", { itermethod: "count", method: "feedback", iterations: 3 }],
        outerend: ["block_end", { itermethod: "count", method: "feedback", iterations: 2 }],
      },
      [
        ["box", "outerbegin", 0],
        ["outerbegin", "innerbegin", 0],
        ["innerbegin", "move", 0],
        ["move", "innerend", 0],
        ["innerend", "outerend", 0],
      ],
    );
    expect(Math.min(...xs(cook(graph, "/outerend", EMPTY_COOK_CACHE, operationOf).geometry))).toBe(5.5);
  });

  it("reports a block that is not whole on its end, and a begin with no Block Path", () => {
    const lone = graphOf({ box: ["box"], end: ["block_end"] }, [["box", "end", 0]]);
    expect(cook(lone, "/end", EMPTY_COOK_CACHE, operationOf).problems.map((p) => p.message)).toEqual(["no Block Begin names this Block End"]);
    const unlinked = graphOf({ box: ["box"], begin: ["block_begin"] }, [["box", "begin", 0]]);
    const result = cook(unlinked, "/begin", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems[0]?.message).toContain("Block Path is empty");
    expect(result.geometry?.points.count).toBe(8);
  });

  it("reports a detail() that reads nothing", () => {
    const graph = graphOf({ box: ["box"], move: ["xform", { ty: { expr: 'detail("../nothing", "iteration")' } }] }, [["box", "move", 0]]);
    expect(cook(graph, "/move", EMPTY_COOK_CACHE, operationOf).problems[0]?.message).toContain("names no node");
  });
});

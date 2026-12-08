// For-Each loops in the cook (ADR 0021): the body runs once per iteration with that
// iteration's begin and metadata, results are gathered, and an unchanged loop is all
// cache hits.
import type { Graph, GraphNode, NodeTypeRef, ParmValue, Wire } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { positions, type Geometry } from "../geometry/index.js";
import { OPERATIONS, type Operation } from "../operations/index.js";
import { EMPTY_COOK_CACHE, cook, cookCacheSize } from "./cook.js";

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

/** The graph with the node at `path` given new parms. */
function withParms(graph: Graph, path: string, parms: Readonly<Record<string, ParmValue>>): Graph {
  return { ...graph, nodes: { ...graph.nodes, [path]: { ...(graph.nodes[path] as GraphNode), parms } } };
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

  it("cooks an unchanged loop from the cache: one hit, the body does not run", () => {
    const three = feedbackLoop(3);
    runs = [];
    const first = cook(three, "/end", EMPTY_COOK_CACHE, operationOf);
    expect(runs.filter((name) => name === "xform")).toHaveLength(3);
    runs = [];
    const again = cook(three, "/end", first.cache, operationOf);
    expect(runs).toEqual([]);
    expect(again.geometry).toBe(first.geometry);
  });

  it("runs the body again when the loop changes, reusing only the first iteration's entry", () => {
    const three = feedbackLoop(3);
    const first = cook(three, "/end", EMPTY_COOK_CACHE, operationOf);
    // One iteration more: iteration 0 is the kept first entry, the other three run.
    runs = [];
    const added = cook(withParms(three, "/end", { itermethod: "count", method: "feedback", iterations: 4 }), "/end", first.cache, operationOf);
    expect(runs).toEqual(["xform", "xform", "xform"]);
    expect(Math.min(...xs(added.geometry))).toBe(3.5);
    // A change inside the body runs every iteration.
    runs = [];
    const moved = cook(withParms(three, "/move", { tx: 2 }), "/end", first.cache, operationOf);
    expect(runs).toEqual(["xform", "xform", "xform"]);
    expect(Math.min(...xs(moved.geometry))).toBe(5.5);
  });

  it("does not run the body for a change below the loop", () => {
    const graph = graphOf(
      { box: ["box"], begin: ["block_begin", { blockpath: "../end", method: "feedback" }], move: ["xform", { tx: 1 }], end: ["block_end", { itermethod: "count", method: "feedback", iterations: 3 }], after: ["xform", { ty: 1 }] },
      [
        ["box", "begin", 0],
        ["begin", "move", 0],
        ["move", "end", 0],
        ["end", "after", 0],
      ],
    );
    const first = cook(graph, "/after", EMPTY_COOK_CACHE, operationOf);
    runs = [];
    cook(withParms(graph, "/after", { ty: 2 }), "/after", first.cache, operationOf);
    expect(runs).toEqual(["xform"]);
  });

  it("runs the body again when what it reads from outside the block changes: a wire, a ch() reference, the stash", () => {
    const graph = graphOf(
      {
        box: ["box"],
        extra: ["box", { scale: 1 }],
        stored: ["filecache", { loadfromcache: true, cachename: "piece" }],
        begin: ["block_begin", { blockpath: "../end", method: "input" }],
        move: ["xform", { ty: { expr: "(ch ../ctlmove/ty)" } }],
        ctlmove: ["xform", { ty: 1 }],
        join: ["merge"],
        end: ["block_end", { itermethod: "count", method: "merge", iterations: 3 }],
      },
      [
        ["box", "begin", 0],
        ["begin", "move", 0],
        ["move", "join", 0],
        ["extra", "join", 1],
        ["stored", "join", 2],
        ["join", "end", 0],
      ],
    );
    const stash = new Map([["piece", cook(graph, "/box", EMPTY_COOK_CACHE, operationOf).geometry as Geometry]]);
    const first = cook(graph, "/end", EMPTY_COOK_CACHE, operationOf, stash);
    expect(first.problems).toEqual([]);
    runs = [];
    const again = cook(graph, "/end", first.cache, operationOf, stash);
    expect(runs).toEqual([]);
    expect(again.geometry).toBe(first.geometry);

    runs = [];
    cook(withParms(graph, "/extra", { scale: 2 }), "/end", first.cache, operationOf, stash);
    expect(runs.filter((name) => name === "merge")).toHaveLength(3);

    runs = [];
    cook(withParms(graph, "/ctlmove", { ty: 2 }), "/end", first.cache, operationOf, stash);
    expect(runs.filter((name) => name === "xform")).toHaveLength(3);

    runs = [];
    const restashed = new Map([["piece", cook(graph, "/extra", EMPTY_COOK_CACHE, operationOf).geometry as Geometry]]);
    runs = [];
    cook(graph, "/end", first.cache, operationOf, restashed);
    expect(runs.filter((name) => name === "merge")).toHaveLength(3);
  });

  it("gives the body's problems and printf lines again when the loop comes from the cache", () => {
    const graph = graphOf(
      {
        box: ["box"],
        begin: ["block_begin", { blockpath: "../end", method: "input" }],
        meta: ["block_meta", { blockpath: "../end" }],
        say: ["attribwrangle", { class: "detail", snippet: 'int i = detail(1, "iteration"); printf("%d\\n", i);' }],
        bad: ["xform", { tx: { expr: "1 +" } }],
        end: ["block_end", { itermethod: "count", method: "merge", iterations: 2 }],
      },
      [
        ["box", "begin", 0],
        ["begin", "say", 0],
        ["meta", "say", 1],
        ["say", "bad", 0],
        ["bad", "end", 0],
      ],
    );
    const first = cook(graph, "/end", EMPTY_COOK_CACHE, operationOf);
    expect(first.problems.map((problem) => problem.path)).toEqual(["/bad"]);
    expect(first.logs).toEqual([{ path: "/say", lines: ["0", "1"] }]);
    const again = cook(graph, "/end", first.cache, operationOf);
    expect(again.logs).toEqual(first.logs);
    expect(again.problems).toEqual(first.problems);
  });

  it("keeps a cache that does not grow with the iteration count", () => {
    const few = cook(feedbackLoop(3), "/end", EMPTY_COOK_CACHE, operationOf);
    const many = cook(feedbackLoop(300), "/end", EMPTY_COOK_CACHE, operationOf);
    expect(cookCacheSize(many.cache)).toBe(cookCacheSize(few.cache));
    const graph = forEachPrimitive();
    expect(cookCacheSize(cook(graph, "/end", EMPTY_COOK_CACHE, operationOf).cache)).toBeLessThanOrEqual(cookCacheSize(few.cache) + 2);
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

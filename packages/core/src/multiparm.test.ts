import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { applyTransaction } from "./apply-transaction.js";
import type { Command } from "./command.js";
import { declaredParms, instanceIndex, multiparmCount, renumberedName } from "./declared-parms.js";
import type { Graph, ParmValue } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { createRegistry, type MultiParmTemplate, type NodeType } from "./node-type.js";
import { saveGraph } from "./save-graph.js";
import { validate } from "./validate.js";

const points: MultiParmTemplate = {
  name: "points",
  label: "Number of Points",
  type: "multi",
  default: 1,
  parms: [
    { name: "usept#", label: "Use Point #", type: "toggle", default: true },
    { name: "pt#", label: "Point #", type: "float", size: 3, default: 0 },
  ],
};

const add: NodeType = {
  type: "test::add::v1",
  inputs: [],
  outputs: [{ type: "geo" }],
  parms: [{ name: "t", type: "float", size: 3, default: 0, defaults: [0, 1] }, points, { name: "note", type: "string", default: "" }],
};
const types = createRegistry([add]);

/** `/add1` with two points, and `/ref1` whose `note` reads the second point's y. */
function graph(): Graph {
  const created = applyTransaction(
    { nodes: {}, wires: [] },
    [
      { type: "node/create", nodeType: "test::add::v1", parent: "/", name: "add1", parms: { points: 2, pt1x: 1, pt2y: 2, usept2: false } },
      { type: "node/create", nodeType: "test::add::v1", parent: "/", name: "ref1", parms: { note: { expr: "(ch ../add1/pt2y) + (ch ../add1/pt1x)" } } },
    ],
    types,
  );
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  return created.graph;
}

function parmsOf(g: Graph, path: string): Record<string, ParmValue> {
  return { ...g.nodes[path]?.parms };
}

function apply(g: Graph, command: Command): Graph {
  const result = applyCommand(g, command, types);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

/** Applying `command`, then its inverse, gives the original graph. */
function roundTrips(g: Graph, command: Command): void {
  const result = applyCommand(g, command, types);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  const back = applyTransaction(result.graph, result.inverse, types);
  if (!back.ok) throw new Error(JSON.stringify(back.error));
  expect(back.graph).toEqual(g);
}

describe("declaredParms: tuples and multiparms", () => {
  it("stores a tuple as one parm per component, with per-component defaults", () => {
    const names = declaredParms(add, {}).map((parm) => [parm.template.name, parm.template.type === "button" ? null : parm.template.default]);
    expect(names).toEqual([
      ["tx", 0],
      ["ty", 1],
      ["tz", 0],
      ["points", 1],
      ["usept1", true],
      ["pt1x", 0],
      ["pt1y", 0],
      ["pt1z", 0],
      ["note", ""],
    ]);
  });

  it("gives as many instances as the count holds, numbering names and labels", () => {
    const declared = declaredParms(add, { points: 2 });
    const usept2 = declared.find((parm) => parm.template.name === "usept2");
    expect(usept2?.template.label).toBe("Use Point 2");
    expect(usept2?.instance).toEqual({ multi: points, index: 2 });
    expect(declared.find((parm) => parm.template.name === "pt2z")?.tuple).toEqual({ name: "pt2", component: 2, color: false });
    expect(declared.find((parm) => parm.template.name === "points")?.countOf).toBe(points);
  });

  it("falls back to the default count for one that is no whole number from 0", () => {
    expect(multiparmCount(points, { points: -1 })).toBe(1);
    expect(multiparmCount(points, { points: { expr: "3" } })).toBe(1);
    expect(multiparmCount(points, { points: 0 })).toBe(0);
  });

  it("reads and rewrites the instance number in a name", () => {
    expect(instanceIndex(points, "pt12x")).toBe(12);
    expect(instanceIndex(points, "usept3")).toBe(3);
    expect(instanceIndex(points, "pt1q")).toBeNull();
    expect(instanceIndex(points, "pt01x")).toBeNull();
    expect(instanceIndex(points, "ptx")).toBeNull();
    expect(renumberedName(points, "pt3y", 5)).toBe("pt5y");
  });
});

describe("node/create with multiparms", () => {
  it("fills the default count of instances, and as many as an override asks", () => {
    expect(parmsOf(graph(), "/ref1")).toEqual({ tx: 0, ty: 1, tz: 0, points: 1, usept1: true, pt1x: 0, pt1y: 0, pt1z: 0, note: { expr: "(ch ../add1/pt2y) + (ch ../add1/pt1x)" } });
    expect(parmsOf(graph(), "/add1")).toMatchObject({ points: 2, usept1: true, pt1x: 1, usept2: false, pt2x: 0, pt2y: 2, pt2z: 0 });
  });

  it("refuses a parm of an instance past the count, and a count that is negative or an expression", () => {
    const create = (parms: Record<string, ParmValue>) =>
      applyCommand({ nodes: {}, wires: [] }, { type: "node/create", nodeType: "test::add::v1", parent: "/", parms }, types);
    expect(create({ pt2x: 1 })).toMatchObject({ ok: false, error: { type: "undeclared-parm" } });
    expect(create({ points: -1 })).toMatchObject({ ok: false, error: { type: "parm-out-of-range" } });
    expect(create({ points: { expr: "2" } })).toMatchObject({ ok: false, error: { type: "wrong-parm-kind" } });
  });
});

describe("parm/set on a multiparm's count", () => {
  it("adds instances with defaults at the end", () => {
    const g = apply(graph(), { type: "parm/set", path: "/add1", parm: "points", value: 3 });
    expect(parmsOf(g, "/add1")).toMatchObject({ points: 3, usept3: true, pt3x: 0, pt3y: 0, pt3z: 0, pt2y: 2 });
    roundTrips(graph(), { type: "parm/set", path: "/add1", parm: "points", value: 3 });
  });

  it("drops the last instances, and undo brings their values back", () => {
    const g = apply(graph(), { type: "parm/set", path: "/add1", parm: "points", value: 1 });
    expect(parmsOf(g, "/add1")["pt2y"]).toBeUndefined();
    expect(parmsOf(g, "/add1")["usept2"]).toBeUndefined();
    roundTrips(graph(), { type: "parm/set", path: "/add1", parm: "points", value: 0 });
  });

  it("refuses an expression or a negative count", () => {
    expect(applyCommand(graph(), { type: "parm/set", path: "/add1", parm: "points", value: { expr: "2" } }, types)).toMatchObject({ ok: false });
    expect(applyCommand(graph(), { type: "parm/set", path: "/add1", parm: "points", value: -2 }, types)).toMatchObject({
      ok: false,
      error: { type: "parm-out-of-range" },
    });
  });

  it("sets a tuple component and an instance parm like any parm", () => {
    const g = apply(apply(graph(), { type: "parm/set", path: "/add1", parm: "ty", value: 5 }), { type: "parm/set", path: "/add1", parm: "pt2z", value: { expr: "(ch ty)" } });
    expect(parmsOf(g, "/add1")).toMatchObject({ ty: 5, pt2z: { expr: "(ch ty)" } });
    expect(applyCommand(graph(), { type: "parm/set", path: "/add1", parm: "pt3x", value: 1 }, types)).toMatchObject({
      ok: false,
      error: { type: "undeclared-parm" },
    });
  });
});

describe("multiparm/insert", () => {
  it("inserts an instance with defaults, moving the later ones up with their references", () => {
    const result = applyCommand(graph(), { type: "multiparm/insert", path: "/add1", parm: "points", index: 2 }, types);
    if (!result.ok) throw new Error("refused");
    const parms = parmsOf(result.graph, "/add1");
    expect(parms).toMatchObject({ points: 3, pt1x: 1, usept2: true, pt2y: 0, usept3: false, pt3y: 2 });
    expect(parmsOf(result.graph, "/ref1")["note"]).toEqual({ expr: "(ch ../add1/pt3y) + (ch ../add1/pt1x)" });
    expect(result.events[0]).toEqual({ type: "parm:changed", path: "/add1", parm: "points", value: 3, previous: 2 });
    expect(result.events).toContainEqual({
      type: "parm:changed",
      path: "/ref1",
      parm: "note",
      value: { expr: "(ch ../add1/pt3y) + (ch ../add1/pt1x)" },
      previous: { expr: "(ch ../add1/pt2y) + (ch ../add1/pt1x)" },
    });
  });

  it("appends at count + 1, and undoes exactly", () => {
    expect(parmsOf(apply(graph(), { type: "multiparm/insert", path: "/add1", parm: "points", index: 3 }), "/add1")).toMatchObject({ points: 3, pt3x: 0 });
    for (const index of [1, 2, 3]) roundTrips(graph(), { type: "multiparm/insert", path: "/add1", parm: "points", index });
  });

  it("renumbers references held inside the instances themselves", () => {
    const g = apply(graph(), { type: "parm/set", path: "/add1", parm: "pt2x", value: { expr: "(ch pt1x) + (ch pt2y)" } });
    const inserted = apply(g, { type: "multiparm/insert", path: "/add1", parm: "points", index: 1 });
    expect(parmsOf(inserted, "/add1")["pt3x"]).toEqual({ expr: "(ch pt2x) + (ch pt3y)" });
    roundTrips(g, { type: "multiparm/insert", path: "/add1", parm: "points", index: 1 });
  });

  it("refuses an index out of range or a parm that is no multiparm", () => {
    expect(applyCommand(graph(), { type: "multiparm/insert", path: "/add1", parm: "points", index: 4 }, types)).toMatchObject({
      ok: false,
      error: { type: "instance-out-of-range", count: 2 },
    });
    expect(applyCommand(graph(), { type: "multiparm/insert", path: "/add1", parm: "note", index: 1 }, types)).toMatchObject({
      ok: false,
      error: { type: "not-a-multiparm" },
    });
  });
});

describe("multiparm/remove", () => {
  it("removes an instance, moving the later ones down with their references", () => {
    const g = apply(graph(), { type: "multiparm/remove", path: "/add1", parm: "points", index: 1 });
    expect(parmsOf(g, "/add1")).toMatchObject({ points: 1, usept1: false, pt1y: 2 });
    expect(parmsOf(g, "/add1")["pt2y"]).toBeUndefined();
    // The reference to the removed point 1 now names instance 0, which never exists.
    expect(parmsOf(g, "/ref1")["note"]).toEqual({ expr: "(ch ../add1/pt1y) + (ch ../add1/pt0x)" });
    expect(validate(g, types)).toContainEqual(expect.objectContaining({ type: "broken-reference", path: "/ref1", reference: "../add1/pt0x" }));
  });

  it("undoes exactly, references included", () => {
    for (const index of [1, 2]) roundTrips(graph(), { type: "multiparm/remove", path: "/add1", parm: "points", index });
  });

  it("refuses an index past the count", () => {
    expect(applyCommand(graph(), { type: "multiparm/remove", path: "/add1", parm: "points", index: 3 }, types)).toMatchObject({
      ok: false,
      error: { type: "instance-out-of-range" },
    });
  });
});

describe("validate, save and load with multiparms", () => {
  it("accepts every instance parm up to the count and reports one past it", () => {
    expect(validate(graph(), types)).toEqual([]);
    const g = graph();
    const node = g.nodes["/add1"];
    if (node === undefined) throw new Error("fixture");
    const extra: Graph = { ...g, nodes: { ...g.nodes, "/add1": { ...node, parms: { ...node.parms, pt3x: 1 } } } };
    expect(validate(extra, types)).toContainEqual({ type: "undeclared-parm", path: "/add1", parm: "pt3x" });
  });

  it("round-trips through save and load, filling a missing instance parm from its default", () => {
    const loaded = loadGraph(saveGraph(graph()), types);
    expect(loaded.ok && loaded.graph).toEqual(graph());
    const text = JSON.stringify(saveGraph(graph())).replace('"pt2z":0,', "");
    expect(text).not.toContain("pt2z");
    const partial = loadGraph(JSON.parse(text), types);
    expect(partial.ok && partial.graph.nodes["/add1"]?.parms["pt2z"]).toBe(0);
  });
});

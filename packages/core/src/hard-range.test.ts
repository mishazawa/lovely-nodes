import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Graph } from "./graph.js";
import { clampToHardRange, hardRangeOf, outOfHardRange } from "./hard-range.js";
import { createRegistry, type NodeType, type ValueParmTemplate } from "./node-type.js";
import { fillParms } from "./parms.js";
import { validate } from "./validate.js";

const count: ValueParmTemplate = { name: "count", type: "int", default: 1, range: [0, 10], lockMin: true };
const mix: ValueParmTemplate = { name: "mix", type: "float", default: 0.5, range: [0, 1], lockMin: true, lockMax: true };
const soft: ValueParmTemplate = { name: "soft", type: "float", default: 0, range: [0, 1] };

const nodeType: NodeType = {
  type: "test::ranged::v1",
  inputs: [],
  outputs: [],
  parms: [
    count,
    mix,
    soft,
    { name: "scale", type: "float", default: 1, size: 3, range: [0, 10], lockMin: true },
    { name: "pts", type: "multi", default: 1, parms: [{ name: "w#", type: "float", default: 1, range: [0, 5], lockMax: true }] },
  ],
};
const types = createRegistry([nodeType]);

function graphWith(parms: Graph["nodes"][string]["parms"]): Graph {
  return { nodes: { "/a": { type: nodeType.type, parms, flags: { display: true } } }, wires: [] };
}

describe("hardRangeOf", () => {
  it("gives the locked ends of the range", () => {
    expect(hardRangeOf(count)).toEqual({ min: 0 });
    expect(hardRangeOf(mix)).toEqual({ min: 0, max: 1 });
    expect(hardRangeOf(soft)).toEqual({});
  });
});

describe("outOfHardRange", () => {
  it("tells a plain number past a locked end, never an expression or a soft end", () => {
    expect(outOfHardRange(count, -1)).toBe(true);
    expect(outOfHardRange(count, 25)).toBe(false);
    expect(outOfHardRange(mix, 1.5)).toBe(true);
    expect(outOfHardRange(mix, 1)).toBe(false);
    expect(outOfHardRange(soft, -3)).toBe(false);
    expect(outOfHardRange(count, { expr: "-1" })).toBe(false);
  });
});

describe("clampToHardRange", () => {
  it("brings a number back to the locked ends only", () => {
    expect(clampToHardRange(count, -4)).toBe(0);
    expect(clampToHardRange(count, 40)).toBe(40);
    expect(clampToHardRange(mix, 2)).toBe(1);
    expect(clampToHardRange(soft, -3)).toBe(-3);
  });
});

describe("node/create and parm/set refuse a plain value past a locked end", () => {
  it("node/create", () => {
    expect(fillParms(nodeType, { count: -1 })).toEqual({
      ok: false,
      error: { type: "parm-out-of-range", parm: "count", value: -1, min: 0 },
    });
    expect(fillParms(nodeType, { mix: 2 })).toEqual({
      ok: false,
      error: { type: "parm-out-of-range", parm: "mix", value: 2, min: 0, max: 1 },
    });
    expect(fillParms(nodeType, { count: 25, soft: -9, mix: { expr: "5" } }).ok).toBe(true);
  });

  it("parm/set, per tuple component and per multiparm instance", () => {
    const created = fillParms(nodeType, {});
    if (!created.ok) throw new Error("fill failed");
    const graph = graphWith(created.parms);
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "count", value: -1 }, types)).toEqual({
      ok: false,
      error: { type: "parm-out-of-range", parm: "count", value: -1, min: 0 },
    });
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "scaley", value: -0.5 }, types)).toMatchObject({
      ok: false,
      error: { type: "parm-out-of-range", parm: "scaley" },
    });
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "w1", value: 6 }, types)).toMatchObject({
      ok: false,
      error: { type: "parm-out-of-range", parm: "w1", max: 5 },
    });
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "count", value: { expr: "-1" } }, types).ok).toBe(true);
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "count", value: 99 }, types).ok).toBe(true);
  });
});

describe("validate", () => {
  it("reports a plain value past a locked end loaded from a file", () => {
    const created = fillParms(nodeType, {});
    if (!created.ok) throw new Error("fill failed");
    const graph = graphWith({ ...created.parms, count: -2, scalez: -1, mix: { expr: "9" } });
    expect(validate(graph, types)).toEqual([
      { type: "parm-out-of-range", path: "/a", parm: "count", value: -2, min: 0 },
      { type: "parm-out-of-range", path: "/a", parm: "scalez", value: -1, min: 0 },
    ]);
  });
});

describe("createRegistry", () => {
  it("refuses a locked end without a range", () => {
    const bad: NodeType = { ...nodeType, type: "test::bad::v1", parms: [{ name: "n", type: "int", default: 0, lockMin: true }] };
    expect(() => createRegistry([bad])).toThrow(/lockMin.*range/);
    const inBlock: NodeType = {
      ...nodeType,
      type: "test::bad2::v1",
      parms: [{ name: "m", type: "multi", parms: [{ name: "n#", type: "float", default: 0, lockMax: true }] }],
    };
    expect(() => createRegistry([inBlock])).toThrow(/lockMax.*range/);
  });
});

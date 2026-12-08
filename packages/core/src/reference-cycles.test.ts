import { describe, expect, it } from "vitest";
import type { GraphNode, ParmValue } from "./graph.js";
import { referenceCycles } from "./reference-cycles.js";

function node(parms: Record<string, ParmValue> = {}): GraphNode {
  return { type: "test::thing::v1", parms, flags: {} };
}

function cyclesOf(nodes: Record<string, GraphNode>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [path, byParm] of referenceCycles(nodes)) {
    for (const [parm, cycle] of byParm) result[`${path}:${parm}`] = cycle;
  }
  return result;
}

describe("referenceCycles", () => {
  it("finds nothing without references, or along a chain that does not close", () => {
    expect(cyclesOf({ "/a": node({ x: 1 }) })).toEqual({});
    expect(
      cyclesOf({
        "/a": node({ x: { expr: "(ch ../b/y)" } }),
        "/b": node({ y: { expr: "(ch ../c/z) + (ch ../c/z)" } }),
        "/c": node({ z: 3 }),
      }),
    ).toEqual({});
  });

  it("finds a self-reference", () => {
    expect(cyclesOf({ "/a": node({ tz: { expr: "(ch tz) + 1" }, ty: { expr: "(ch tz)" } }) })).toEqual({
      "/a:tz": [{ path: "/a", parm: "tz" }],
    });
  });

  it("finds a cycle of two parms on one node", () => {
    const cycle = [
      { path: "/a", parm: "x" },
      { path: "/a", parm: "y" },
    ];
    expect(cyclesOf({ "/a": node({ y: { expr: "(ch x)" }, x: { expr: "(ch y)" } }) })).toEqual({
      "/a:x": cycle,
      "/a:y": cycle,
    });
  });

  it("finds a cycle across three nodes and subnet levels, sorted by path then parm", () => {
    const cycle = [
      { path: "/net", parm: "amount" },
      { path: "/net/inner", parm: "a" },
      { path: "/src", parm: "w" },
    ];
    const nodes = {
      "/src": node({ w: { expr: "(ch ../net/inner/a)" } }),
      "/net": node({ amount: { expr: "(ch /src/w)" } }),
      "/net/inner": node({ a: { expr: "(ch ../amount)" } }),
      "/reader": node({ r: { expr: "(ch ../src/w)" } }),
    };
    expect(cyclesOf(nodes)).toEqual({ "/src:w": cycle, "/net:amount": cycle, "/net/inner:a": cycle });
  });

  it("reports every parm of parms that reach each other, and not the ones only feeding in", () => {
    // a -> b -> a and b -> c -> b: one strongly connected component of three parms.
    const nodes = {
      "/n": node({
        a: { expr: "(ch b)" },
        b: { expr: "(ch a) (ch c)" },
        c: { expr: "(ch b)" },
        d: { expr: "(ch a)" },
      }),
    };
    const cycles = cyclesOf(nodes);
    expect(Object.keys(cycles).sort()).toEqual(["/n:a", "/n:b", "/n:c"]);
    expect(cycles["/n:a"]).toEqual([
      { path: "/n", parm: "a" },
      { path: "/n", parm: "b" },
      { path: "/n", parm: "c" },
    ]);
  });

  it("ignores broken and above-root references", () => {
    expect(
      cyclesOf({ "/a": node({ x: { expr: "(ch ../gone/y) (ch ../../q) (ch nothing)" } }) }),
    ).toEqual({});
  });

  it("handles a long cycle without deep recursion", () => {
    const nodes: Record<string, GraphNode> = {};
    const count = 20000;
    for (let i = 0; i < count; i++) nodes[`/n${i}`] = node({ v: { expr: `(ch ../n${(i + 1) % count}/v)` } });
    const cycles = referenceCycles(nodes);
    expect(cycles.size).toBe(count);
    expect(cycles.get("/n0")?.get("v")).toHaveLength(count);
  });
});

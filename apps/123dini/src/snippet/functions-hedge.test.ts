import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays, linePointsFixture, type Geometry } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet } from "./run.js";
import { hedge_next, hedge_nextequiv } from "./runtime-hedge.js";
import { topologyCache } from "./runtime-topology.js";
import { compileOk } from "./snippet.test-helpers.js";

// A triangle (half-edges 0-2) and a quad (3-6) sharing the edge between points 1
// and 2 (half-edges 1 and 6), an empty polygon, and a lone point 5.
const mixed = geometryFromArrays({
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [2, 0, 0],
    [2, 1, 0],
    [9, 9, 9],
  ],
  polygons: [[0, 1, 2], [1, 3, 4, 2], []],
});

/** What a detail run of `source` prints, one string. */
function printedBy(source: string, inputs: readonly (Geometry | undefined)[] = [linePointsFixture(1), mixed]): string {
  const result = runSnippet(compileOk(source), { inputs, runOver: "detail" });
  expect(result.problems).toEqual([]);
  return result.log.join("\n");
}

/** `printf` of `expression` for half-edges -1 … 7 of input 1, space-separated. */
function perHedge(expression: string): string {
  return printedBy(`for (int h = -1; h < 8; h++) printf("%d ", ${expression});`).trim();
}

describe("pointhedge, primhedge, vertexhedge", () => {
  it("find a half-edge from a point, a primitive or a vertex", () => {
    // houdini-check: the lowest-numbered half-edge is the one given when several qualify.
    expect(printedBy('for (int p = -1; p < 7; p++) printf("%d ", pointhedge(1, p));').trim()).toBe("-1 0 1 2 4 5 -1 -1");
    expect(printedBy('printf("%d %d %d %d", primhedge(1, 0), primhedge(1, 1), primhedge(1, 2), primhedge(1, 3));')).toBe("0 3 -1 -1");
    expect(perHedge("vertexhedge(1, h)")).toBe("-1 0 1 2 3 4 5 6 -1");
  });

  it("find the half-edge from one point to another, in that direction only", () => {
    // houdini-check: that the direction matters.
    const source = 'printf("%d %d %d %d %d", pointhedge(1, 1, 2), pointhedge(1, 2, 1), pointhedge(1, 1, 3), pointhedge(1, 3, 1), pointhedge(1, 0, 4));';
    expect(printedBy(source)).toBe("1 6 3 -1 -1");
  });
});

describe("walking half-edges", () => {
  it("hedge_next and hedge_prev go round the polygon", () => {
    expect(perHedge("hedge_next(1, h)")).toBe("-1 1 2 0 4 5 6 3 -1");
    expect(perHedge("hedge_prev(1, h)")).toBe("-1 2 0 1 6 3 4 5 -1");
  });

  it("give the source and destination vertices and points", () => {
    expect(perHedge("hedge_srcvertex(1, h)")).toBe("-1 0 1 2 3 4 5 6 -1");
    expect(perHedge("hedge_dstvertex(1, h)")).toBe("-1 1 2 0 4 5 6 3 -1");
    expect(perHedge("hedge_srcpoint(1, h)")).toBe("-1 0 1 2 1 3 4 2 -1");
    expect(perHedge("hedge_dstpoint(1, h)")).toBe("-1 1 2 0 3 4 2 1 -1");
    expect(perHedge("hedge_presrcpoint(1, h)")).toBe("-1 2 0 1 2 1 3 4 -1");
    expect(perHedge("hedge_postdstpoint(1, h)")).toBe("-1 2 0 1 4 2 1 3 -1");
    expect(perHedge("hedge_prim(1, h)")).toBe("-1 0 0 0 1 1 1 1 -1");
  });

  it("hedge_isvalid says which numbers are half-edges", () => {
    expect(perHedge("hedge_isvalid(1, h)")).toBe("0 1 1 1 1 1 1 1 0");
    expect(printedBy('printf("%d", hedge_isvalid(2, 0));')).toBe("0");
  });
});

describe("equivalent half-edges", () => {
  it("join the same two points in either direction", () => {
    expect(perHedge("hedge_nextequiv(1, h)")).toBe("-1 0 6 2 3 4 5 1 -1");
    // houdini-check: -1 for an invalid half-edge.
    expect(perHedge("hedge_equivcount(1, h)")).toBe("-1 1 2 1 1 1 1 2 -1");
    // houdini-check: the primary is the lowest-numbered equivalent here.
    expect(perHedge("hedge_primary(1, h)")).toBe("-1 0 1 2 3 4 5 1 -1");
    expect(perHedge("hedge_isprimary(1, h)")).toBe("0 1 1 1 1 1 1 0 0");
    const source = 'printf("%d %d %d %d %d", hedge_isequiv(1, 1, 6), hedge_isequiv(1, 6, 1), hedge_isequiv(1, 0, 0), hedge_isequiv(1, 0, 1), hedge_isequiv(1, 1, 7));';
    expect(printedBy(source)).toBe("1 1 1 0 0");
  });

  it("pair up every edge of a closed cube", () => {
    const source = `
      int ok = 1;
      for (int h = 0; h < 24; h++) {
        int other = hedge_nextequiv(0, h);
        if (other == h || hedge_nextequiv(0, other) != h || hedge_equivcount(0, h) != 2) ok = 0;
        if (hedge_srcpoint(0, other) != hedge_dstpoint(0, h)) ok = 0;
        if (hedge_isprimary(0, h) + hedge_isprimary(0, other) != 1) ok = 0;
      }
      printf("%d", ok);`;
    expect(printedBy(source, [cubeFixture()])).toBe("1");
  });
});

describe("half-edge functions", () => {
  it("leave the inputs unchanged and build the index once per run and input", () => {
    const input = cubeFixture();
    const before = Array.from(input.vertexPoint);
    const result = runSnippet(compileOk("i@h = pointhedge(0, @ptnum); i@d = hedge_dstpoint(0, i@h);"), { inputs: [input], runOver: "point" });
    expect(result.problems).toEqual([]);
    expect(Array.from(input.vertexPoint)).toEqual(before);
    expect(result.geometry.vertexPoint).toBe(input.vertexPoint);

    const cache = topologyCache([input]);
    expect(hedge_next(cache, 0, 3)).toBe(0);
    const built = cache.byInput.get(0)?.halfEdges;
    expect(built).toBeDefined();
    expect(hedge_nextequiv(cache, 0, 0)).not.toBe(0);
    expect(cache.byInput.get(0)?.halfEdges).toBe(built);
  });

  it("are not functions of parm expressions", () => {
    const result = evaluateExpression("hedge_next(0, 0)");
    expect(result.ok).toBe(false);
    expect(result.problems.map((p) => p.message)).toEqual(["unknown function 'hedge_next'"]);
  });
});

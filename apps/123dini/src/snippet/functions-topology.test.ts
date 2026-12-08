import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays, linePointsFixture, readAttributeRow, type Geometry } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { runSnippet } from "./run.js";
import { neighbours, pointprims, primpoints, topologyCache } from "./runtime-topology.js";
import { compileOk } from "./snippet.test-helpers.js";

// A triangle (vertices 0-2) and a quad (3-6) sharing points 1 and 2, an empty
// polygon, and a lone point 5.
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

describe("primpoints, primvertices, primvertexcount", () => {
  it("give a primitive's corners in winding order", () => {
    expect(printedBy('printf("%d %d %d", primpoints(1, 0), primpoints(1, 1), primpoints(1, 2));')).toBe("{0,1,2} {1,3,4,2} {}");
    expect(printedBy('printf("%d %d", primvertices(1, 0), primvertices(1, 1));')).toBe("{0,1,2} {3,4,5,6}");
    expect(printedBy('printf("%d %d %d", primvertexcount(1, 0), primvertexcount(1, 1), primvertexcount(1, 2));')).toBe("3 4 0");
  });

  it("give empty or 0 for a missing primitive or input", () => {
    const source = 'printf("%d %d %d %d %d", primpoints(1, 3), primpoints(1, -1), primvertices(2, 0), primvertexcount(1, 9), primvertexcount(-1, 0));';
    expect(printedBy(source)).toBe("{} {} {} 0 0");
  });
});

describe("pointprims, pointvertices", () => {
  it("give the primitives and vertices using a point, ascending", () => {
    // houdini-check: the order (ascending here).
    const source = 'for (int p = 0; p < 6; p++) printf("%d %d;", pointprims(1, p), pointvertices(1, p));';
    expect(printedBy(source)).toBe("{0} {0};{0,1} {1,3};{0,1} {2,6};{1} {4};{1} {5};{} {};");
  });

  it("give empty for a missing point or input", () => {
    expect(printedBy('printf("%d %d %d", pointprims(1, 6), pointvertices(1, -1), pointprims(3, 0));')).toBe("{} {} {}");
  });
});

describe("vertexpoint, vertexprim, vertexprimindex, vertexindex, primpoint", () => {
  it("convert between linear vertices, primitive corners and points", () => {
    const source = 'for (int v = 0; v < 7; v++) printf("%d %d %d;", vertexpoint(1, v), vertexprim(1, v), vertexprimindex(1, v));';
    expect(printedBy(source)).toBe("0 0 0;1 0 1;2 0 2;1 1 0;3 1 1;4 1 2;2 1 3;");
    expect(printedBy('printf("%d %d %d", vertexindex(1, 1, 0), vertexindex(1, 1, 3), vertexindex(1, 0, 2));')).toBe("3 6 2");
    expect(printedBy('printf("%d %d", primpoint(1, 1, 1), primpoint(1, 0, 2));')).toBe("3 2");
  });

  it("give -1 for what is not there", () => {
    const source = `printf("%d %d %d %d %d %d %d %d",
      vertexpoint(1, 7), vertexprim(1, -1), vertexprimindex(1, 99),
      vertexindex(1, 0, 3), vertexindex(1, 2, 0), vertexindex(1, 0, -1),
      primpoint(1, 1, 4), primpoint(2, 0, 0));`;
    expect(printedBy(source)).toBe("-1 -1 -1 -1 -1 -1 -1 -1");
  });
});

describe("neighbours, neighbourcount, neighbour", () => {
  it("give the points sharing an edge, ascending", () => {
    // houdini-check: the order (ascending here).
    const source = 'for (int p = 0; p < 6; p++) printf("%d %d %d;", neighbours(1, p), neighbourcount(1, p), neighbour(1, p, 1));';
    expect(printedBy(source)).toBe("{1,2} 2 2;{0,2,3} 3 2;{0,1,4} 3 1;{1,4} 2 4;{2,3} 2 3;{} 0 -1;");
  });

  it("gives every cube corner three neighbours", () => {
    expect(printedBy('printf("%d %d", neighbours(1, 0), neighbours(1, 7));', [linePointsFixture(1), cubeFixture()])).toBe("{1,2,4} {3,5,6}");
  });

  it("gives empty, 0 or -1 for a missing point, neighbour or input", () => {
    const source = 'printf("%d %d %d %d %d", neighbours(1, 6), neighbourcount(1, -1), neighbour(1, 0, 2), neighbour(1, 0, -1), neighbourcount(2, 0));';
    expect(printedBy(source)).toBe("{} 0 -1 -1 0");
  });
});

describe("topology queries", () => {
  it("read input 0 as it came in, and the run over it", () => {
    const input = cubeFixture();
    const result = runSnippet(compileOk("i@n = neighbourcount(0, @ptnum); i@c = len(pointprims(0, @ptnum));"), {
      inputs: [input],
      runOver: "point",
    });
    expect(result.problems).toEqual([]);
    for (const name of ["n", "c"]) {
      const attribute = result.geometry.points.attributes.get(name);
      if (attribute === undefined) return expect.fail(`no point attribute ${name}`);
      expect(Array.from({ length: 8 }, (_, row) => readAttributeRow(attribute, row))).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
    }
    expect(result.geometry.vertexPoint).toBe(input.vertexPoint);
    expect(result.geometry.primStart).toBe(input.primStart);
    expect(Array.from(input.primStart)).toEqual([0, 4, 8, 12, 16, 20, 24]);
  });

  it("give a new array each call: changing it changes nothing else", () => {
    expect(printedBy('int a[] = primpoints(1, 0); a[0] = 99; printf("%d", primpoints(1, 0));')).toBe("{0,1,2}");
  });

  it("build each list once per run and input", () => {
    const cache = topologyCache([undefined, mixed]);
    expect(pointprims(cache, 1, 1)).toEqual([0, 1]);
    const built = cache.byInput.get(1)?.pointPrimitives;
    expect(built).toBeDefined();
    expect(pointprims(cache, 1, 2)).toEqual([0, 1]);
    expect(cache.byInput.get(1)?.pointPrimitives).toBe(built);
    expect(neighbours(cache, 1, 4)).toEqual([2, 3]);
    expect(cache.byInput.size).toBe(1);
    expect(primpoints(cache, 0, 0)).toEqual([]);
    expect(cache.byInput.size).toBe(1);
  });

  it("are not functions of parm expressions", () => {
    const result = evaluateExpression("primvertexcount(0, 0)");
    expect(result.ok).toBe(false);
    expect(result.problems.map((p) => p.message)).toEqual(["unknown function 'primvertexcount'"]);
  });
});

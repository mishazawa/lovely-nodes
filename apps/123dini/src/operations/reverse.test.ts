import { describe, expect, it } from "vitest";
import { checkGeometry, createAttribute, geometryFromArrays, getAttribute, withAttribute, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { reverse } from "./reverse.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of reverse.declaration.parms) parms[parm.name] = parm.default;
  return reverse.run([input], { ...parms, ...overrides });
}

const two = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2], [0, 1, 2]] });
const withN = withAttribute(
  withAttribute(two, "primitive", "N", { ...createAttribute("vector", 0), values: Float32Array.from([0, 0, 1, 0, 0, 1]) }),
  "vertex",
  "N",
  { ...createAttribute("vector", 0), values: new Float32Array(18).fill(1) },
);

describe("reverse", () => {
  it("reverses the group's primitives only", () => {
    const result = run(two, { group: "1" });
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect([...result.geometry.vertexPoint]).toEqual([0, 1, 2, 0, 2, 1]);
  });

  it("negates primitive and vertex N of the reversed primitives, unless told not to", () => {
    const result = run(withN, { group: "0" });
    const primN = getAttribute(result.geometry, "primitive", "N");
    expect(primN?.type === "vector" ? [...primN.values] : []).toEqual([-0, -0, -1, 0, 0, 1]);
    const vertexN = getAttribute(result.geometry, "vertex", "N");
    expect(vertexN?.type === "vector" ? [...vertexN.values.subarray(0, 3)] : []).toEqual([-1, -1, -1]);
    expect(vertexN?.type === "vector" ? [...vertexN.values.subarray(9, 12)] : []).toEqual([1, 1, 1]);
    const kept = getAttribute(run(withN, { revnormals: false }).geometry, "primitive", "N");
    expect(kept).toBe(getAttribute(withN, "primitive", "N"));
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});

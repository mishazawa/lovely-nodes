// UV Project and UV Transform (ADR 0025): vertex uv written, point uv dropped, groups,
// the class kept by UV Transform, and the inputs unchanged.
import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, geometryFromArrays, getAttribute, type Geometry } from "../geometry/index.js";
import type { Operation, Parms } from "./declaration.js";
import { uvProject } from "./uvproject.js";
import { uvTransform } from "./uvtransform.js";

function run(operation: Operation, input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return operation.run([input], { ...parms, ...overrides });
}

function uv(geometry: Geometry, elementClass: "point" | "vertex"): number[][] {
  const attribute = getAttribute(geometry, elementClass, "uv");
  if (attribute === undefined || attribute.type !== "vector") return [];
  const out: number[][] = [];
  for (let i = 0; i < attribute.values.length; i += 3) out.push([0, 1].map((k) => Math.round((attribute.values[i + k] as number) * 1e4) / 1e4));
  return out;
}

const square = () => geometryFromArrays({ points: [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]], polygons: [[0, 1, 2, 3]] });

describe("uvproject", () => {
  it("writes vertex uv, keeps topology, and leaves the input alone", () => {
    const input = square();
    const result = run(uvProject, input);
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect(uv(result.geometry, "vertex")).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    expect(result.geometry.vertexPoint).toBe(input.vertexPoint);
    expect(getAttribute(input, "vertex", "uv")).toBeUndefined();
  });

  it("drops a point uv and keeps it, per vertex, on primitives outside the group", () => {
    const input = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [2, 0, 0]],
      polygons: [[0, 1, 2], [1, 3, 2]],
      pointAttributes: { uv: { type: "vector", values: [[0.1, 0.1, 0], [0.2, 0.2, 0], [0.3, 0.3, 0], [0.4, 0.4, 0]] } },
    });
    const result = run(uvProject, input, { group: "1" }).geometry;
    expect(getAttribute(result, "point", "uv")).toBeUndefined();
    expect(uv(result, "vertex").slice(0, 3)).toEqual([[0.1, 0.1], [0.2, 0.2], [0.3, 0.3]]);
    expect(uv(result, "vertex")[4]).toEqual([2.5, 0.5]);
    expect(uv(input, "point")).toHaveLength(4);
  });

  it("box-projects a cube to whole faces", () => {
    const faces = uv(run(uvProject, cubeFixture(), { projection: "box" }).geometry, "vertex");
    expect(faces).toHaveLength(24);
    for (const row of faces) for (const c of row) expect([0, 1]).toContain(c);
  });

  it("is an error without an input", () => {
    expect(run(uvProject, undefined).problems[0]?.severity).toBe("error");
  });
});

describe("uvtransform", () => {
  it("moves, turns and scales vertex uv about the pivot", () => {
    const projected = run(uvProject, square()).geometry;
    const moved = run(uvTransform, projected, { tx: 1 }).geometry;
    expect(uv(moved, "vertex")).toEqual([[1, 0], [2, 0], [2, 1], [1, 1]]);
    const turned = run(uvTransform, projected, { rz: 90, px: 0.5, py: 0.5 }).geometry;
    expect(uv(turned, "vertex")).toEqual([[1, 0], [1, 1], [0, 1], [0, 0]]);
    const scaled = run(uvTransform, projected, { scale: 2 }).geometry;
    expect(uv(scaled, "vertex")[2]).toEqual([2, 2]);
    expect(uv(projected, "vertex")[2]).toEqual([1, 1]);
  });

  it("keeps a point uv on points, and moves only the group's", () => {
    const input = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]], pointAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } } });
    const result = run(uvTransform, input, { group: "1", grouptype: "points", ty: 0.5 }).geometry;
    expect(getAttribute(result, "vertex", "uv")).toBeUndefined();
    expect(uv(result, "point")).toEqual([[0, 0], [1, 0.5], [0, 1]]);
  });

  it("warns and passes the input through when there is no uv", () => {
    const input = cubeFixture();
    const result = run(uvTransform, input);
    expect(result.geometry).toBe(input);
    expect(result.problems[0]?.severity).toBe("warning");
  });
});

import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { pointNormals, polygonNormal, primitiveNormals } from "./polygonNormal.js";
import { withAttribute } from "./withAttribute.js";
import { attributeFromRows } from "./attribute.js";

describe("polygonNormal", () => {
  it("follows the counter-clockwise winding (right-hand rule)", () => {
    const quad = quadFixture();
    const p = quad.points.attributes.get("P");
    if (p === undefined || p.type === "string") throw new Error("no P");
    expect(polygonNormal(p.values as Float32Array, quad.vertexPoint, 0, 4)).toEqual([0, 1, 0]);
  });

  it("is zero for a degenerate polygon", () => {
    const flat = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2]] });
    const p = flat.points.attributes.get("P");
    if (p === undefined || p.type === "string") throw new Error("no P");
    expect(polygonNormal(p.values as Float32Array, flat.vertexPoint, 0, 3)).toEqual([0, 0, 0]);
  });
});

describe("primitiveNormals", () => {
  it("gives the cube's six faces six axis directions", () => {
    const normals = primitiveNormals(cubeFixture());
    const rows: string[] = [];
    for (let i = 0; i < normals.length; i += 3) rows.push([normals[i], normals[i + 1], normals[i + 2]].map((x) => Math.round(x as number)).join(","));
    expect(new Set(rows).size).toBe(6);
  });
});

describe("pointNormals", () => {
  it("averages the normals of the primitives using a point", () => {
    expect(Array.from(pointNormals(quadFixture()))).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  });

  it("uses the point attribute N when there is one", () => {
    const quad = quadFixture();
    const n = attributeFromRows("vector", [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]]);
    expect(Array.from(pointNormals(withAttribute(quad, "point", "N", n)))).toEqual([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
  });
});

import { describe, expect, it } from "vitest";
import { cubeFixture, gridFixture, quadFixture, withGroup, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { groupCreate } from "./groupcreate.js";

function run(input: Geometry, overrides: Parms) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of groupCreate.declaration.parms) parms[parm.name] = parm.default;
  return groupCreate.run([input], { ...parms, ...overrides });
}

function members(geometry: Geometry, elementClass: "point" | "primitive", name: string): number[] {
  const table = elementClass === "point" ? geometry.points : geometry.primitives;
  const group = table.groups.get(name);
  if (group === undefined) return expect.fail(`no ${elementClass} group ${name}`);
  return [...group].flatMap((member, row) => (member === 1 ? [row] : []));
}

describe("Group", () => {
  it("puts every primitive in the group by default, leaving the input alone", () => {
    const cube = cubeFixture();
    const result = run(cube, {});
    expect(result.problems).toEqual([]);
    expect(members(result.geometry, "primitive", "group1")).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cube.primitives.groups.size).toBe(0);
  });

  it("takes a base pattern of numbers", () => {
    expect(members(run(cubeFixture(), { basegroup: "1 3-4" }).geometry, "primitive", "group1")).toEqual([1, 3, 4]);
  });

  it("keeps points inside a bounding box", () => {
    const result = run(quadFixture(), { grouptype: "points", groupname: "near", groupbounding: true, tx: -0.5, tz: -0.5, sizex: 0.2, sizey: 0.2, sizez: 0.2 });
    expect(members(result.geometry, "point", "near")).toEqual([0]);
  });

  it("keeps primitives facing up", () => {
    const cube = cubeFixture();
    const result = run(cube, { groupnormal: true, groupname: "top" });
    expect(members(result.geometry, "primitive", "top")).toHaveLength(1);
  });

  it("keeps the elements an expression accepts", () => {
    const grid = gridFixture(3, 3);
    const result = run(grid, { grouptype: "points", groupexpression: true, expression: "@ptnum % 2 == 0" });
    expect(result.problems).toEqual([]);
    expect(members(result.geometry, "point", "group1")).toEqual([0, 2, 4, 6, 8]);
  });

  it("reports an expression that does not compile, and passes the input through", () => {
    const quad = quadFixture();
    const result = run(quad, { groupexpression: true, expression: "@P.y >" });
    expect(result.geometry).toBe(quad);
    expect(result.problems[0]?.message).toMatch(/^Expression: /);
  });

  it("combines with an existing group", () => {
    const quad = withGroup(quadFixture(), "point", "g", Uint8Array.of(1, 1, 0, 0));
    const base = { grouptype: "points", groupname: "g", basegroup: "1-2" };
    expect(members(run(quad, { ...base, mergeop: "union" }).geometry, "point", "g")).toEqual([0, 1, 2]);
    expect(members(run(quad, { ...base, mergeop: "intersect" }).geometry, "point", "g")).toEqual([1]);
    expect(members(run(quad, { ...base, mergeop: "subtract" }).geometry, "point", "g")).toEqual([0]);
    expect(members(run(quad, { ...base, mergeop: "replace" }).geometry, "point", "g")).toEqual([1, 2]);
  });

  it("refuses a bad group name", () => {
    const result = run(quadFixture(), { groupname: "1bad" });
    expect(result.problems[0]?.severity).toBe("error");
  });
});

describe("Group of edges", () => {
  const pairs = (geometry: Geometry, name: string) => Array.from(geometry.edgeGroups.get(name) ?? []);

  it("puts the pattern's edges in an edge group", () => {
    const result = run(cubeFixture(), { grouptype: "edges", basegroup: "p0-1-3", groupname: "rim" });
    expect(result.problems).toEqual([]);
    expect(pairs(result.geometry, "rim")).toEqual([0, 1, 1, 3]);
  });

  it("keeps the edges inside a box and those between faces at an angle", () => {
    const top = run(cubeFixture(), { grouptype: "edges", groupbounding: true, ty: 0.5, sizey: 0.2, groupname: "top" });
    expect(pairs(top.geometry, "top")).toEqual([2, 3, 2, 6, 3, 7, 6, 7]);
    const grid = gridFixture(3, 3);
    const sharp = run(grid, { grouptype: "edges", groupedgeangle: true, minedgeangle: 1 });
    expect(pairs(sharp.geometry, "group1")).toEqual([]);
    expect(run(cubeFixture(), { grouptype: "edges", groupedgeangle: true }).geometry.edgeGroups.get("group1")?.length).toBe(24);
  });

  it("merges with an edge group of the same name and warns about tests that do not apply", () => {
    const first = run(cubeFixture(), { grouptype: "edges", basegroup: "p0-1", groupname: "e" }).geometry;
    const union = run(first, { grouptype: "edges", basegroup: "p0-2", groupname: "e", mergeop: "union" });
    expect(pairs(union.geometry, "e")).toEqual([0, 1, 0, 2]);
    expect(run(cubeFixture(), { grouptype: "edges", groupnormal: true }).problems[0]?.severity).toBe("warning");
  });
});

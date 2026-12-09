import { describe, expect, it } from "vitest";
import { cubeFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import {
  listItem,
  listItems,
  listLength,
  pointNeighbourLists,
  pointPrimitiveLists,
  pointVertexLists,
  type ElementLists,
} from "./pointLists.js";

// A triangle and a quad sharing points 1 and 2, an empty polygon, a lone point 5,
// and a polygon that repeats point 0.
const mixed = geometryFromArrays({
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [2, 0, 0],
    [2, 1, 0],
    [9, 9, 9],
  ],
  polygons: [[0, 1, 2], [1, 3, 4, 2], [], [0, 0, 3]],
});

function all(lists: ElementLists, count: number): number[][] {
  return Array.from({ length: count }, (_, i) => listItems(lists, i));
}

describe("pointVertexLists", () => {
  it("lists each point's vertices in ascending order", () => {
    expect(all(pointVertexLists(mixed), 6)).toEqual([[0, 7, 8], [1, 3], [2, 6], [4, 9], [5], []]);
  });

  it("gives every cube corner three vertices", () => {
    const lists = pointVertexLists(cubeFixture());
    for (let p = 0; p < 8; p++) expect(listLength(lists, p)).toBe(3);
  });
});

describe("pointPrimitiveLists", () => {
  it("lists each point's primitives once, ascending", () => {
    expect(all(pointPrimitiveLists(mixed), 6)).toEqual([[0, 3], [0, 1], [0, 1], [1, 3], [1], []]);
    expect(listItems(pointPrimitiveLists(cubeFixture()), 0)).toEqual([0, 2, 4]);
  });
});

describe("pointNeighbourLists", () => {
  it("lists the points sharing an edge, once each, ascending, never the point itself", () => {
    expect(all(pointNeighbourLists(mixed), 6)).toEqual([[1, 2, 3], [0, 2, 3], [0, 1, 4], [0, 1, 4], [2, 3], []]);
    expect(listItems(pointNeighbourLists(cubeFixture()), 0)).toEqual([1, 2, 4]);
  });

  it("counts a two-sided polygon's edge once", () => {
    const pair = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], polygons: [[0, 1]] });
    expect(all(pointNeighbourLists(pair), 2)).toEqual([[1], [0]]);
  });

  it("does not join the ends of an open polyline", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2]], open: [0] });
    expect(all(pointNeighbourLists(line), 3)).toEqual([[1], [0, 2], [1]]);
  });
});

describe("list readers", () => {
  const lists = pointVertexLists(mixed);

  it("give empty, 0 or -1 out of range", () => {
    expect(listItems(lists, -1)).toEqual([]);
    expect(listItems(lists, 6)).toEqual([]);
    expect(listItems(lists, 0.5)).toEqual([]);
    expect(listLength(lists, 99)).toBe(0);
    expect(listItem(lists, 0, 2)).toBe(8);
    expect(listItem(lists, 0, 3)).toBe(-1);
    expect(listItem(lists, 0, -1)).toBe(-1);
    expect(listItem(lists, 6, 0)).toBe(-1);
  });

  it("give a new array each time", () => {
    const a = listItems(lists, 0);
    a[0] = 99;
    expect(listItems(lists, 0)).toEqual([0, 7, 8]);
  });
});

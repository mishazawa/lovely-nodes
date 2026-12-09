import { describe, expect, it } from "vitest";
import { createAttribute, readAttributeRow } from "./attribute.js";
import { gatherAttribute, gatherGroup, gatherTable, keepRowsAndAdd } from "./gatherRows.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

function rowsOf(attribute: ReturnType<typeof gatherAttribute>, count: number): unknown[] {
  return Array.from({ length: count }, (_, row) => readAttributeRow(attribute, row));
}

describe("gatherRows", () => {
  const g = geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
    pointAttributes: {
      id: { type: "int", values: [10, 11, 12], default: -1 },
      tag: { type: "string", values: ["a", "b", "a"], default: "none" },
    },
    groups: { point: { odd: [1] } },
  });

  it("copies, reorders, repeats and adds default rows", () => {
    const sources = Int32Array.from([2, 0, -1, 1, 1]);
    const table = gatherTable(g.points, sources);
    expect(table.count).toBe(5);
    expect(rowsOf(table.attributes.get("P")!, 5)).toEqual([[2, 0, 0], [0, 0, 0], [0, 0, 0], [1, 0, 0], [1, 0, 0]]);
    expect(rowsOf(table.attributes.get("id")!, 5)).toEqual([12, 10, -1, 11, 11]);
    expect(rowsOf(table.attributes.get("tag")!, 5)).toEqual(["a", "a", "none", "b", "b"]);
    expect([...table.groups.get("odd")!]).toEqual([0, 0, 0, 1, 1]);
  });

  it("uses a float attribute's default and leaves the input alone", () => {
    const column = createAttribute("vector2", 2, [7, 8]);
    const gathered = gatherAttribute(column, Int32Array.from([-1, 0]));
    expect(rowsOf(gathered, 2)).toEqual([[7, 8], [7, 8]]);
    expect(gathered).not.toBe(column);
    expect([...gatherGroup(Uint8Array.from([1, 0]), Int32Array.from([1, -1, 0]))]).toEqual([0, 0, 1]);
    expect(g.points.count).toBe(3);
    expect(rowsOf(g.points.attributes.get("tag")!, 3)).toEqual(["a", "b", "a"]);
  });

  it("keepRowsAndAdd keeps every row and adds new ones", () => {
    expect([...keepRowsAndAdd(2, 3)]).toEqual([0, 1, -1, -1, -1]);
  });
});

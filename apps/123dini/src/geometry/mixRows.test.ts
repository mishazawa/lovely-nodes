import { describe, expect, it } from "vitest";
import { createAttribute, type Attribute } from "./attribute.js";
import type { ElementTable } from "./geometry.js";
import { mixTable, rowMixBuilder } from "./mixRows.js";

describe("mixTable", () => {
  it("sums floats by weight and takes ints and groups from the heaviest row", () => {
    const f = createAttribute("float", 3);
    f.values.set([1, 2, 4]);
    const i = createAttribute("int", 3);
    i.values.set([7, 8, 9]);
    const table: ElementTable = { count: 3, attributes: new Map<string, Attribute>([["f", f], ["i", i]]), groups: new Map([["g", Uint8Array.from([0, 1, 0])]]) };
    const builder = rowMixBuilder();
    builder.add(new Map([[0, 0.25], [1, 0.25], [2, 0.5]]));
    builder.add(new Map([[1, 1]]));
    const out = mixTable(table, builder.build());
    const fo = out.attributes.get("f");
    expect(fo?.type === "float" ? Array.from(fo.values) : []).toEqual([2.75, 2]);
    const io = out.attributes.get("i");
    expect(io?.type === "int" ? Array.from(io.values) : []).toEqual([9, 8]);
    expect(Array.from(out.groups.get("g") ?? [])).toEqual([0, 1]);
  });
});

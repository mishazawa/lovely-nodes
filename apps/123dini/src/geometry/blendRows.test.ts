import { describe, expect, it } from "vitest";
import { createAttribute, type Attribute } from "./attribute.js";
import { blendTable } from "./blendRows.js";
import type { ElementTable } from "./geometry.js";

describe("blendTable", () => {
  it("interpolates floats and takes ints, strings and groups from the nearer row", () => {
    const f = createAttribute("vector", 2);
    f.values.set([0, 0, 0, 10, 20, 30]);
    const i = createAttribute("int", 2);
    i.values.set([1, 2]);
    const s = { type: "string" as const, size: 1 as const, indices: Int32Array.from([0, 1]), strings: ["a", "b"], default: "" };
    const table: ElementTable = { count: 2, attributes: new Map<string, Attribute>([["f", f], ["i", i], ["s", s]]), groups: new Map<string, Uint8Array>([["g", Uint8Array.from([1, 0])]]) };
    const out = blendTable(table, Int32Array.from([0, 0, 1]), Int32Array.from([1, 1, 1]), Float32Array.from([0.25, 0.75, 0]));
    expect(out.count).toBe(3);
    const fo = out.attributes.get("f");
    expect(fo?.type === "vector" ? Array.from(fo.values) : []).toEqual([2.5, 5, 7.5, 7.5, 15, 22.5, 10, 20, 30]);
    const io = out.attributes.get("i");
    expect(io?.type === "int" ? Array.from(io.values) : []).toEqual([1, 2, 2]);
    const so = out.attributes.get("s");
    expect(so?.type === "string" ? Array.from(so.indices) : []).toEqual([0, 1, 1]);
    expect(Array.from(out.groups.get("g") ?? [])).toEqual([1, 0, 0]);
    expect(Array.from(f.values)).toEqual([0, 0, 0, 10, 20, 30]);
  });
});

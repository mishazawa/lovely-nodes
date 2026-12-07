import { describe, expect, it } from "vitest";
import type { Wire } from "./graph.js";
import { wireIndex } from "./wire-index.js";

const a0: Wire = { from: { node: "/src1", output: 0 }, to: { node: "/a1", input: 0 } };
const a1: Wire = { from: { node: "/src1", output: 1 }, to: { node: "/a1", input: 1 } };
const b0: Wire = { from: { node: "/a1", output: 0 }, to: { node: "/b1", input: 0 } };

describe("wire index", () => {
  it("finds wires by their to node and input, and by their from node, in list order", () => {
    const index = wireIndex([a0, a1, b0]);
    expect(index.into.get("/a1")?.get(1)).toBe(a1);
    expect([...(index.into.get("/a1")?.values() ?? [])]).toEqual([a0, a1]);
    expect(index.from.get("/src1")).toEqual([a0, a1]);
    expect(index.from.get("/b1")).toBeUndefined();
  });

  it("is built once per wire list and anew for a new list", () => {
    const wires = [a0, b0];
    expect(wireIndex(wires)).toBe(wireIndex(wires));
    const next = [...wires, a1];
    expect(wireIndex(next)).not.toBe(wireIndex(wires));
    expect(wireIndex(next).into.get("/a1")?.get(1)).toBe(a1);
  });
});

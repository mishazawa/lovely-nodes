import { describe, expect, it } from "vitest";
import type { Wire } from "./graph.js";
import { compareWires, wireInto, wiresTouching, withWire, withoutWireInto } from "./wires.js";

const a0: Wire = { from: { node: "/src1", output: 0 }, to: { node: "/a1", input: 0 } };
const a1: Wire = { from: { node: "/src1", output: 0 }, to: { node: "/a1", input: 1 } };
const b0: Wire = { from: { node: "/a1", output: 0 }, to: { node: "/b1", input: 0 } };

describe("wire lists", () => {
  it("orders wires by their to end", () => {
    expect([b0, a1, a0].sort(compareWires)).toEqual([a0, a1, b0]);
  });

  it("inserts a wire in sorted position without touching the input list", () => {
    const wires = [a0, b0];
    expect(withWire(wires, a1)).toEqual([a0, a1, b0]);
    expect(wires).toEqual([a0, b0]);
  });

  it("finds and removes the wire into an input", () => {
    expect(wireInto([a0, a1], { node: "/a1", input: 1 })).toBe(a1);
    expect(wireInto([a0], { node: "/a1", input: 1 })).toBeUndefined();
    expect(withoutWireInto([a0, a1, b0], { node: "/a1", input: 0 })).toEqual([a1, b0]);
  });

  it("lists wires touching a node at either end", () => {
    expect(wiresTouching([a0, a1, b0], "/a1")).toEqual([a0, a1, b0]);
    expect(wiresTouching([a0, a1, b0], "/b1")).toEqual([b0]);
  });
});

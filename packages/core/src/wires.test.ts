import { describe, expect, it } from "vitest";
import type { Wire } from "./graph.js";
import { compareWires, reaches, wireInto, wiresFrom, wiresInto, wiresTouching, withWire, withoutWireInto } from "./wires.js";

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

describe("reaches", () => {
  it("follows wires downstream from a node", () => {
    expect(reaches([a0, b0], "/src1", "/b1")).toBe(true);
    expect(reaches([a0, b0], "/a1", "/b1")).toBe(true);
  });

  it("does not follow wires upstream", () => {
    expect(reaches([a0, b0], "/b1", "/src1")).toBe(false);
  });

  it("counts a node as reaching itself", () => {
    expect(reaches([], "/a1", "/a1")).toBe(true);
  });

  it("terminates on a graph that already has a cycle", () => {
    const back: Wire = { from: { node: "/b1", output: 0 }, to: { node: "/a1", input: 1 } };
    expect(reaches([a0, b0, back], "/a1", "/src1")).toBe(false);
  });
});

describe("wires at a node", () => {
  it("lists the wires into and out of a node", () => {
    expect(wiresInto([a0, a1, b0], "/a1")).toEqual([a0, a1]);
    expect(wiresInto([a0, a1, b0], "/src1")).toEqual([]);
    expect(wiresFrom([a0, a1, b0], "/src1")).toEqual([a0, a1]);
    expect(wiresFrom([a0, a1, b0], "/b1")).toEqual([]);
  });

  it("follows wires downstream", () => {
    expect(reaches([a0, b0], "/src1", "/b1")).toBe(true);
    expect(reaches([a0, b0], "/b1", "/src1")).toBe(false);
    expect(reaches([a0, b0], "/a1", "/a1")).toBe(true);
  });
});

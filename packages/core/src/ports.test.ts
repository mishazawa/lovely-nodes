import { describe, expect, it } from "vitest";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { portsOf } from "./ports.js";

const types: NodeTypeRegistry = createRegistry([
  { type: "test::source::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  {
    type: "test::overlay::v1",
    inputs: [{ accepts: ["video"] }, { accepts: ["video"], label: "Top" }],
    outputs: [{ type: "video" }],
    minInputs: 1,
    parms: [{ name: "x", type: "int", default: 0 }],
  },
  {
    type: "test::blend::v1",
    inputs: [{ accepts: ["video"] }],
    multiInput: { accepts: ["video"], min: 2 },
    outputs: [{ type: "video" }, { type: "audio" }],
    parms: [],
  },
]);

describe("portsOf", () => {
  it("gives a type with no inputs its outputs only", () => {
    const ports = portsOf({ type: "test::source::v1", parms: {} }, types);
    expect(ports?.inputs).toEqual([]);
    expect(ports?.multiInput).toBeUndefined();
    expect(ports?.outputs).toEqual([{ type: "video" }]);
  });

  it("gives fixed inputs and minInputs as the type declares them", () => {
    const ports = portsOf({ type: "test::overlay::v1", parms: { x: 3 } }, types);
    expect(ports?.inputs).toEqual([{ accepts: ["video"] }, { accepts: ["video"], label: "Top" }]);
    expect(ports?.minInputs).toBe(1);
    expect(ports?.multiInput).toBeUndefined();
    expect(ports?.outputs).toEqual([{ type: "video" }]);
  });

  it("gives a multi-input after the fixed inputs", () => {
    const ports = portsOf({ type: "test::blend::v1", parms: {} }, types);
    expect(ports?.inputs).toEqual([{ accepts: ["video"] }]);
    expect(ports?.multiInput).toEqual({ accepts: ["video"], min: 2 });
    expect(ports?.outputs).toEqual([{ type: "video" }, { type: "audio" }]);
  });

  it("is undefined for an unknown type", () => {
    expect(portsOf({ type: "test::missing::v1", parms: {} }, types)).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { createRegistry, getNodeType, type NodeType } from "./node-type.js";

const blur: NodeType = {
  type: "test::blur::v1",
  inputs: [{ accepts: ["video"] }],
  outputs: [{ type: "video" }],
  parms: [{ name: "radius", type: "float", default: 1 }],
};

describe("node type registry", () => {
  it("finds a registered node type by its reference", () => {
    const types = createRegistry([blur]);
    expect(getNodeType(types, "test::blur::v1")).toBe(blur);
  });

  it("returns undefined for an unknown reference", () => {
    expect(getNodeType(createRegistry([]), "test::nope::v1")).toBeUndefined();
  });

  it("refuses two node types with the same reference", () => {
    expect(() => createRegistry([blur, blur])).toThrow(/test::blur::v1/);
  });
});

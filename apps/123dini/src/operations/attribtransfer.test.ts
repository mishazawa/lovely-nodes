// Attribute Transfer: the node around transferPointAttributes.
import { describe, expect, it } from "vitest";
import { createAttribute, getAttribute, linePointsFixture, quadFixture, withAttribute } from "../geometry/index.js";
import { attribTransfer } from "./attribtransfer.js";
import type { Parms } from "./declaration.js";

function parmsOf(overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of attribTransfer.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

describe("Attribute Transfer", () => {
  it("transfers point attributes but never P", () => {
    const quad = quadFixture();
    const source = withAttribute(linePointsFixture(3), "point", "w", createAttribute("float", 3, [4]));
    const result = attribTransfer.run([quad, source], parmsOf());
    expect(result.problems).toEqual([]);
    const w = getAttribute(result.geometry, "point", "w");
    expect(w?.type === "float" ? Array.from(w.values) : undefined).toEqual([4, 4, 4, 4]);
    expect(getAttribute(result.geometry, "point", "P")).toBe(getAttribute(quad, "point", "P"));
  });

  it("reports a missing input", () => {
    expect(attribTransfer.run([quadFixture()], parmsOf()).problems).toHaveLength(1);
  });
});

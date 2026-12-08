// Attribute Promote: the node's parms around promoteAttribute.
import { describe, expect, it } from "vitest";
import { createAttribute, getAttribute, quadFixture, withAttribute } from "../geometry/index.js";
import { attribPromote } from "./attribpromote.js";
import type { Parms } from "./declaration.js";

function parmsOf(overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of attribPromote.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

describe("Attribute Promote", () => {
  it("promotes a point attribute to the primitive and leaves the input as it was", () => {
    const quad = withAttribute(quadFixture(), "point", "w", createAttribute("float", 4, [2]));
    const result = attribPromote.run([quad], parmsOf({ inname: "w" }));
    expect(result.problems).toEqual([]);
    const w = getAttribute(result.geometry, "primitive", "w");
    expect(w?.type === "float" ? Array.from(w.values) : undefined).toEqual([2]);
    expect(getAttribute(result.geometry, "point", "w")).toBeUndefined();
    expect(getAttribute(quad, "point", "w")).toBeDefined();
  });

  it("warns about a missing attribute and passes the input on", () => {
    const quad = quadFixture();
    const result = attribPromote.run([quad], parmsOf({ inname: "nope" }));
    expect(result.geometry).toBe(quad);
    expect(result.problems).toHaveLength(1);
  });

  it("does nothing with no name, and refuses to write point P", () => {
    const quad = quadFixture();
    expect(attribPromote.run([quad], parmsOf()).geometry).toBe(quad);
    expect(attribPromote.run([quad], parmsOf({ inname: "w", outname: "P", outclass: "point", inclass: "primitive" })).problems).toHaveLength(1);
  });
});

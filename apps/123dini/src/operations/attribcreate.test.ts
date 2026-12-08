// Attribute Create: one attribute set on a group's elements. Inputs are unchanged afterwards.
import { describe, expect, it } from "vitest";
import { getAttribute, quadFixture } from "../geometry/index.js";
import { attribCreate } from "./attribcreate.js";
import type { Parms } from "./declaration.js";

function parmsOf(overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of attribCreate.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

describe("Attribute Create", () => {
  it("adds a float to every point by default", () => {
    const quad = quadFixture();
    const result = attribCreate.run([quad], parmsOf({ name: "mass", value1: 2.5 }));
    expect(result.problems).toEqual([]);
    const mass = getAttribute(result.geometry, "point", "mass");
    expect(mass?.type === "float" ? Array.from(mass.values) : undefined).toEqual([2.5, 2.5, 2.5, 2.5]);
    expect(getAttribute(quad, "point", "mass")).toBeUndefined();
  });

  it("sets a vector on the group's points and Default on the rest", () => {
    const result = attribCreate.run([quadFixture()], parmsOf({ name: "Cd", type: "vector", group: "0 2", value1: 1, value2: 0, value3: 0, default1: 0.5, default2: 0.5, default3: 0.5 }));
    const cd = getAttribute(result.geometry, "point", "Cd");
    expect(cd?.type === "vector" ? Array.from(cd.values) : undefined).toEqual([1, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0, 0.5, 0.5, 0.5]);
  });

  it("makes strings and ints on primitives and the detail", () => {
    const named = attribCreate.run([quadFixture()], parmsOf({ name: "name", class: "primitive", type: "string", string: "floor" })).geometry;
    const name = getAttribute(named, "primitive", "name");
    expect(name?.type === "string" ? name.strings[name.indices[0] as number] : undefined).toBe("floor");
    const counted = attribCreate.run([quadFixture()], parmsOf({ name: "seed", class: "detail", type: "int", value1: 3.9 })).geometry;
    const seed = getAttribute(counted, "detail", "seed");
    expect(seed?.type === "int" ? Array.from(seed.values) : undefined).toEqual([3]);
  });

  it("refuses a bad name and a P that is not a vector, passing the input on", () => {
    const quad = quadFixture();
    const badName = attribCreate.run([quad], parmsOf({ name: "2bad" }));
    expect(badName.problems).toHaveLength(1);
    expect(badName.geometry).toBe(quad);
    expect(attribCreate.run([quad], parmsOf({ name: "P", type: "float" })).problems).toHaveLength(1);
  });
});

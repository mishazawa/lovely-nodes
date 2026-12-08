// Attribute Create: attributes from a multiparm, set on a group's elements in order.
// Inputs are unchanged afterwards.
import { describe, expect, it } from "vitest";
import { getAttribute, quadFixture } from "../geometry/index.js";
import { attribCreate } from "./attribcreate.js";
import type { Parms } from "./declaration.js";

/** The node's parms with one attribute entry: `entry` names its parms without the number. */
function parmsOf(entry: Parms = {}, group = ""): Parms {
  return { group, numattr: 1, ...numbered(entry, 1) };
}

/** `entry`'s parms as instance `index` of the multiparm (`name` → `name1`, `valuex` → `value1x`). */
function numbered(entry: Parms, index: number): Parms {
  const out: Record<string, string | number | boolean> = {};
  for (const [name, value] of Object.entries(entry)) {
    const base = name.match(/^(name|class|type|string)$/) ? name : name.replace(/^(value|default)/, "$1#");
    out[base.includes("#") ? base.replace("#", String(index)) : `${base}${index}`] = value;
  }
  return out;
}

describe("Attribute Create", () => {
  it("adds a float to every point by default", () => {
    const quad = quadFixture();
    const result = attribCreate.run([quad], parmsOf({ name: "mass", valuex: 2.5 }));
    expect(result.problems).toEqual([]);
    const mass = getAttribute(result.geometry, "point", "mass");
    expect(mass?.type === "float" ? Array.from(mass.values) : undefined).toEqual([2.5, 2.5, 2.5, 2.5]);
    expect(getAttribute(quad, "point", "mass")).toBeUndefined();
  });

  it("sets a vector on the group's points and Default on the rest", () => {
    const result = attribCreate.run([quadFixture()], parmsOf({ name: "Cd", type: "vector", valuex: 1, valuey: 0, valuez: 0, defaultx: 0.5, defaulty: 0.5, defaultz: 0.5 }, "0 2"));
    const cd = getAttribute(result.geometry, "point", "Cd");
    expect(cd?.type === "vector" ? Array.from(cd.values) : undefined).toEqual([1, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0, 0.5, 0.5, 0.5]);
  });

  it("makes strings and ints on primitives and the detail", () => {
    const named = attribCreate.run([quadFixture()], parmsOf({ name: "name", class: "primitive", type: "string", string: "floor" })).geometry;
    const name = getAttribute(named, "primitive", "name");
    expect(name?.type === "string" ? name.strings[name.indices[0] as number] : undefined).toBe("floor");
    const counted = attribCreate.run([quadFixture()], parmsOf({ name: "seed", class: "detail", type: "int", valuex: 3.9 })).geometry;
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

  it("creates several attributes in order; a later entry sees an earlier one", () => {
    const parms = { group: "", numattr: 3, ...numbered({ name: "a", valuex: 1 }, 1), ...numbered({ name: "", valuex: 9 }, 2), ...numbered({ name: "a", valuex: 5, class: "point" }, 3) };
    const result = attribCreate.run([quadFixture()], parms);
    expect(result.problems).toEqual([]);
    const a = getAttribute(result.geometry, "point", "a");
    expect(a?.type === "float" ? Array.from(a.values) : undefined).toEqual([5, 5, 5, 5]);
  });

  it("does nothing with no entries", () => {
    const quad = quadFixture();
    expect(attribCreate.run([quad], { group: "", numattr: 0 }).geometry).toBe(quad);
  });
});

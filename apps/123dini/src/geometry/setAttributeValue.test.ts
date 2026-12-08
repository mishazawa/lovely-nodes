// setAttributeValue: a value written to some rows, the column made when needed.
import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { quadFixture } from "./fixtures.js";
import { getAttribute } from "./geometry.js";
import { setAttributeValue } from "./setAttributeValue.js";
import { withAttribute } from "./withAttribute.js";

describe("setAttributeValue", () => {
  it("makes a new column, the value on the chosen rows and the fallback elsewhere", () => {
    const quad = quadFixture();
    const out = setAttributeValue(quad, "point", "w", "vector2", [1, 2], Uint8Array.of(1, 0, 0, 1), [9, 9]);
    const w = getAttribute(out, "point", "w");
    expect(w?.type === "vector2" ? Array.from(w.values) : undefined).toEqual([1, 2, 9, 9, 9, 9, 1, 2]);
    expect(w?.type === "vector2" ? w.default : undefined).toEqual([9, 9]);
    expect(getAttribute(quad, "point", "w")).toBeUndefined();
  });

  it("keeps the other rows of an attribute of the same type, and its column unchanged", () => {
    const quad = withAttribute(quadFixture(), "point", "id", createAttribute("int", 4, 5));
    const out = setAttributeValue(quad, "point", "id", "int", 7, Uint8Array.of(0, 1, 0, 0));
    const id = getAttribute(out, "point", "id");
    expect(id?.type === "int" ? Array.from(id.values) : undefined).toEqual([5, 7, 5, 5]);
    const before = getAttribute(quad, "point", "id");
    expect(before?.type === "int" ? Array.from(before.values) : undefined).toEqual([5, 5, 5, 5]);
  });

  it("replaces an attribute of another type, and interns strings", () => {
    const quad = withAttribute(quadFixture(), "primitive", "name", createAttribute("float", 1));
    const out = setAttributeValue(quad, "primitive", "name", "string", "roof");
    const name = getAttribute(out, "primitive", "name");
    expect(name?.type === "string" ? name.strings[name.indices[0] as number] : undefined).toBe("roof");
  });

  it("sets the detail's one row", () => {
    const out = setAttributeValue(quadFixture(), "detail", "scale", "float", [2]);
    const scale = getAttribute(out, "detail", "scale");
    expect(scale?.type === "float" ? Array.from(scale.values) : undefined).toEqual([2]);
  });
});

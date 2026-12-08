// promoteAttribute: an attribute moved to another class, values combined per method.
import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { getAttribute, type Geometry } from "./geometry.js";
import { gatheredRows, promoteAttribute } from "./promoteAttribute.js";
import { withAttribute } from "./withAttribute.js";

/** Two triangles sharing the edge 1-2: points 0 1 2 and 1 3 2. */
function twoTriangles(): Geometry {
  return geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], polygons: [[0, 1, 2], [1, 3, 2]] });
}

function floats(geometry: Geometry, elementClass: "point" | "primitive" | "vertex" | "detail", name: string): number[] | undefined {
  const attribute = getAttribute(geometry, elementClass, name);
  return attribute === undefined || attribute.type === "string" ? undefined : Array.from(attribute.values);
}

describe("gatheredRows", () => {
  it("ties primitives to their points and points to the primitives using them", () => {
    const geometry = twoTriangles();
    expect(gatheredRows(geometry, "point", "primitive")).toEqual([[0, 1, 2], [1, 3, 2]]);
    expect(gatheredRows(geometry, "primitive", "point")).toEqual([[0], [0, 1], [0, 1], [1]]);
    expect(gatheredRows(geometry, "point", "detail")).toEqual([[0, 1, 2, 3]]);
    expect(gatheredRows(geometry, "detail", "vertex")).toHaveLength(6);
  });
});

describe("promoteAttribute", () => {
  const withHeat = () => withAttribute(twoTriangles(), "point", "heat", createAttribute("float", 4, [0]));
  function heated(): Geometry {
    const geometry = withHeat();
    const heat = getAttribute(geometry, "point", "heat");
    if (heat?.type === "float") heat.values.set([1, 2, 3, 4]);
    return geometry;
  }

  it("averages points onto primitives and removes the original", () => {
    const out = promoteAttribute(heated(), { name: "heat", from: "point", to: "primitive", method: "average", deleteOriginal: true });
    expect(floats(out!, "primitive", "heat")).toEqual([2, 3]);
    expect(getAttribute(out!, "point", "heat")).toBeUndefined();
  });

  it("takes min, max, sum, first and last", () => {
    const geometry = heated();
    const run = (method: "min" | "max" | "sum" | "first" | "last") => floats(promoteAttribute(geometry, { name: "heat", from: "point", to: "detail", method, deleteOriginal: false })!, "detail", "heat");
    expect(run("min")).toEqual([1]);
    expect(run("max")).toEqual([4]);
    expect(run("sum")).toEqual([10]);
    expect(run("first")).toEqual([1]);
    expect(run("last")).toEqual([4]);
    expect(floats(geometry, "point", "heat")).toEqual([1, 2, 3, 4]);
  });

  it("spreads primitives onto points under a new name, and keeps strings", () => {
    let geometry = withAttribute(twoTriangles(), "primitive", "id", createAttribute("int", 2, 0));
    const id = getAttribute(geometry, "primitive", "id");
    if (id?.type === "int") id.values.set([10, 20]);
    const out = promoteAttribute(geometry, { name: "id", from: "primitive", to: "point", method: "max", newName: "pid", deleteOriginal: false });
    expect(floats(out!, "point", "pid")).toEqual([10, 20, 20, 20]);
    geometry = withAttribute(twoTriangles(), "primitive", "name", { type: "string", size: 1, indices: Int32Array.of(0, 1), strings: ["a", "b"], default: "" });
    const named = getAttribute(promoteAttribute(geometry, { name: "name", from: "primitive", to: "point", method: "last", deleteOriginal: true })!, "point", "name");
    expect(named?.type === "string" ? Array.from(named.indices, (i) => named.strings[i]) : undefined).toEqual(["a", "b", "b", "b"]);
  });

  it("is undefined for a missing attribute", () => {
    expect(promoteAttribute(twoTriangles(), { name: "nope", from: "point", to: "detail", method: "average", deleteOriginal: true })).toBeUndefined();
  });
});

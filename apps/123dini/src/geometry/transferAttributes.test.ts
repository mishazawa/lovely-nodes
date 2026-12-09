// transferPointAttributes: nearest and blended point attributes from a source.
import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { getAttribute, type Geometry } from "./geometry.js";
import { matchingNames, transferPointAttributes } from "./transferAttributes.js";
import { withAttribute } from "./withAttribute.js";

function cloud(points: number[][]): Geometry {
  return geometryFromArrays({ points, polygons: [] });
}

/** Two source points at x 0 and x 1 with heat 0 and 10, id 1 and 2, tag "a" and "b". */
function source(): Geometry {
  let geometry = cloud([[0, 0, 0], [1, 0, 0]]);
  const heat = createAttribute("float", 2, [0]);
  heat.values.set([0, 10]);
  const id = createAttribute("int", 2, 0);
  id.values.set([1, 2]);
  geometry = withAttribute(geometry, "point", "heat", heat);
  geometry = withAttribute(geometry, "point", "id", id);
  return withAttribute(geometry, "point", "tag", { type: "string", size: 1, indices: Int32Array.of(0, 1), strings: ["a", "b"], default: "" });
}

const floats = (g: Geometry, name: string) => {
  const a = getAttribute(g, "point", name);
  return a === undefined || a.type === "string" ? undefined : Array.from(a.values);
};

describe("matchingNames", () => {
  it("takes globs and removes with ^", () => {
    expect(matchingNames(["heat", "id", "Cd", "P"], "* ^id")).toEqual(["heat", "Cd", "P"]);
    expect(matchingNames(["heat", "id"], "h*")).toEqual(["heat"]);
  });
});

describe("transferPointAttributes", () => {
  it("copies the nearest source point's values", () => {
    const destination = cloud([[0.1, 0, 0], [0.8, 0, 0]]);
    const out = transferPointAttributes(destination, source(), { names: "*", maxDistance: Infinity, blendWidth: 0 });
    expect(floats(out, "heat")).toEqual([0, 10]);
    expect(floats(out, "id")).toEqual([1, 2]);
    const tag = getAttribute(out, "point", "tag");
    expect(tag?.type === "string" ? Array.from(tag.indices, (i) => tag.strings[i]) : undefined).toEqual(["a", "b"]);
    expect(getAttribute(destination, "point", "heat")).toBeUndefined();
  });

  it("blends floats within the blend width", () => {
    const destination = cloud([[0.5, 0, 0]]);
    const out = transferPointAttributes(destination, source(), { names: "heat", maxDistance: Infinity, blendWidth: 1 });
    // Both are 0.5 away: equal weights.
    expect(floats(out, "heat")?.[0]).toBeCloseTo(5);
  });

  it("leaves points with no source near enough at their value or the default", () => {
    let destination = cloud([[0.1, 0, 0], [5, 0, 0]]);
    const heat = createAttribute("float", 2, [0]);
    heat.values.set([-1, -1]);
    destination = withAttribute(destination, "point", "heat", heat);
    const out = transferPointAttributes(destination, source(), { names: "heat id", maxDistance: 1, blendWidth: 0 });
    expect(floats(out, "heat")).toEqual([0, -1]);
    expect(floats(out, "id")).toEqual([1, 0]);
  });
});

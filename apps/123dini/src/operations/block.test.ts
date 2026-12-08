// For-Each's pure parts: pieces, iterations, metadata and gathering. Inputs unchanged.
import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays, getAttribute, linePointsFixture, quadFixture } from "../geometry/index.js";
import { gatherResults, loopPlan, metadataGeometry, splitPieces } from "./block.js";

const named = () =>
  geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [2, 0, 0], [3, 0, 0], [2, 1, 0]],
    polygons: [[0, 1, 2], [3, 4, 5], [0, 2, 1]],
    primitiveAttributes: { name: { type: "string", values: ["a", "b", "a"] } },
  });

describe("splitPieces", () => {
  it("makes one piece per primitive, keeping the points it uses", () => {
    const cube = cubeFixture();
    const { pieces, values } = splitPieces(cube, "primitive", undefined);
    expect(pieces).toHaveLength(6);
    expect(values).toEqual([0, 1, 2, 3, 4, 5]);
    expect(pieces.map((piece) => [piece.primitives.count, piece.points.count])).toEqual(Array(6).fill([1, 4]));
    expect(cube.primitives.count).toBe(6);
  });

  it("groups primitives by an attribute's value, in the order the values appear", () => {
    const { pieces, values } = splitPieces(named(), "primitive", "name");
    expect(values).toEqual(["a", "b"]);
    expect(pieces.map((piece) => piece.primitives.count)).toEqual([2, 1]);
    expect(pieces[0]?.points.count).toBe(3);
  });

  it("makes single points without primitives, and says when the attribute is missing", () => {
    const { pieces } = splitPieces(quadFixture(), "point", undefined);
    expect(pieces.map((piece) => [piece.points.count, piece.primitives.count])).toEqual(Array(4).fill([1, 0]));
    expect(splitPieces(quadFixture(), "primitive", "name").problem).toBe("there is no primitive attribute 'name'");
  });
});

describe("loopPlan", () => {
  it("counts iterations with values from Start Value and Increment", () => {
    const plan = loopPlan({ itermethod: "count", iterations: 3, startvalue: 1, increment: 0.5 }, quadFixture());
    expect(plan).toMatchObject({ count: 3, pieces: undefined, values: [1, 1.5, 2], run: [0, 1, 2], problems: [] });
  });

  it("goes by pieces, by attribute when asked, and runs one iteration in Single Pass", () => {
    expect(loopPlan({ itermethod: "pieces", class: "primitive", useattrib: true, attrib: "name" }, named()).values).toEqual(["a", "b"]);
    const single = loopPlan({ itermethod: "pieces", class: "point", dosinglepass: true, singlepass: 2 }, linePointsFixture(5));
    expect(single.count).toBe(5);
    expect(single.run).toEqual([2]);
    expect(loopPlan({ itermethod: "count", iterations: 2, dosinglepass: true, singlepass: 7 }, quadFixture()).problems).toHaveLength(1);
  });
});

describe("metadataGeometry", () => {
  it("holds the iteration as detail attributes", () => {
    const meta = metadataGeometry(2, 5, 1.5);
    const read = (name: string) => {
      const attribute = getAttribute(meta, "detail", name);
      return attribute?.type === "string" ? attribute.strings[0] : attribute?.values[0];
    };
    expect([read("iteration"), read("numiterations"), read("value"), read("ivalue")]).toEqual([2, 5, 1.5, 1]);
    expect(getAttribute(metadataGeometry(0, 1, "roof"), "detail", "value")?.type).toBe("string");
  });
});

describe("gatherResults", () => {
  it("merges every result, or takes the last; the input when none ran and it feeds back", () => {
    const quad = quadFixture();
    expect(gatherResults({ method: "merge" }, [quad, quad], cubeFixture()).geometry.primitives.count).toBe(2);
    expect(gatherResults({ method: "feedback" }, [cubeFixture(), quad], cubeFixture()).geometry).toBe(quad);
    const input = cubeFixture();
    expect(gatherResults({ method: "feedback" }, [], input).geometry).toBe(input);
    expect(gatherResults({ method: "merge" }, [], input).geometry.points.count).toBe(0);
  });
});

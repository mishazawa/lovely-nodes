import { describe, expect, it } from "vitest";
import { geometryFromArrays, linePointsFixture, quadFixture, readAttributeRow, type Geometry } from "../geometry/index.js";
import { runSnippet, type RunResult } from "./run.js";
import { compileOk } from "./snippet-test-helpers.js";

function runWith(source: string, inputs: readonly (Geometry | undefined)[]): RunResult {
  return runSnippet(compileOk(source), { inputs, runOver: "point" });
}

function rows(result: RunResult, name: string): unknown[] {
  const attribute = result.geometry.points.attributes.get(name);
  if (attribute === undefined) return expect.fail(`no point attribute ${name}`);
  return Array.from({ length: result.geometry.points.count }, (_, row) => readAttributeRow(attribute, row));
}

const second = geometryFromArrays({
  points: [[0, 5, 0], [0, 6, 0]],
  pointAttributes: { w: { type: "float", values: [10, 20] }, tag: { type: "string", values: ["a", "b"] } },
  detailAttributes: { total: { type: "int", values: [99] } },
});

describe("@opinputN_name", () => {
  it("reads the same element of another input; past its end reads the default", () => {
    const result = runWith("f@x = f@opinput1_w; v@q = v@opinput1_P; s@t = s@opinput1_tag;", [linePointsFixture(3), second]);
    expect(result.problems).toEqual([]);
    expect(rows(result, "x")).toEqual([[10], [20], [0]]);
    expect(rows(result, "q")).toEqual([[0, 5, 0], [0, 6, 0], [0, 0, 0]]);
    expect(rows(result, "t")).toEqual(["a", "b", ""]);
  });

  it("uses the same class lookup (a detail attribute of the other input)", () => {
    const result = runWith("i@n = i@opinput1_total;", [linePointsFixture(2), second]);
    expect(rows(result, "n")).toEqual([99, 99]);
  });

  it("@opinput0_ reads the first input", () => {
    const result = runWith("v@q = v@opinput0_P * 2;", [linePointsFixture(2)]);
    expect(rows(result, "q")).toEqual([[0, 0, 0], [2, 0, 0]]);
  });

  it("a missing input or attribute reads defaults with one warning", () => {
    const missingInput = runWith("f@x = f@opinput2_w;", [linePointsFixture(3)]);
    expect(missingInput.problems.map((p) => [p.severity, p.message])).toEqual([
      ["warning", "@opinput2_w: input 2 is not connected; reading defaults"],
    ]);
    expect(rows(missingInput, "x")).toEqual([[0], [0], [0]]);
    const missingAttribute = runWith("f@x = f@opinput1_nope + 1;", [quadFixture(), second]);
    expect(missingAttribute.problems.map((p) => p.message)).toEqual(["@opinput1_nope: input 1 has no attribute nope; reading defaults"]);
    expect(rows(missingAttribute, "x")).toEqual([[1], [1], [1], [1]]);
  });

  it("an unconnected input in the middle is undefined: it warns, the later inputs still read", () => {
    const result = runWith("f@x = f@opinput1_w; f@y = f@opinput2_w;", [linePointsFixture(2), undefined, second]);
    expect(result.problems.map((p) => p.message)).toEqual(["@opinput1_w: input 1 is not connected; reading defaults"]);
    expect(rows(result, "x")).toEqual([[0], [0]]);
    expect(rows(result, "y")).toEqual([[10], [20]]);
  });

  it("never changes the other input", () => {
    const before = [...(second.points.attributes.get("w") as { values: Float32Array }).values];
    runWith("f@x = f@opinput1_w;", [linePointsFixture(3), second]);
    expect([...(second.points.attributes.get("w") as { values: Float32Array }).values]).toEqual(before);
  });
});

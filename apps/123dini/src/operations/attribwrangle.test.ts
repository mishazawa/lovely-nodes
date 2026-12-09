import { describe, expect, it } from "vitest";
import { cubeFixture, getAttribute, gridFixture, positions, quadFixture, type Geometry } from "../geometry/index.js";
import { WRANGLE_LOOP_LIMIT, attribWrangle } from "./attribwrangle.js";
import type { Parms } from "./declaration.js";

/** A copy of everything a wrangle could wrongly write into: the P values and the table maps. */
function fingerprint(geometry: Geometry) {
  return {
    p: Array.from(positions(geometry).values),
    points: geometry.points.attributes,
    primitives: geometry.primitives.attributes,
    detail: geometry.detail.attributes,
  };
}

function expectUnchanged(geometry: Geometry, before: ReturnType<typeof fingerprint>): void {
  const after = fingerprint(geometry);
  expect(after.p).toEqual(before.p);
  expect(after.points).toBe(before.points);
  expect(after.primitives).toBe(before.primitives);
  expect(after.detail).toBe(before.detail);
}

function wrangle(inputs: readonly (Geometry | undefined)[], parms: Parms) {
  return attribWrangle.run(inputs, { class: "points", snippet: "", ...parms });
}

describe("attribwrangle", () => {
  it("declares four inputs, the first required, and the run-over menu defaulting to points", () => {
    const { inputs, parms } = attribWrangle.declaration;
    expect(inputs.map((input) => input.required)).toEqual([true, false, false, false]);
    const runOver = parms.find((parm) => parm.name === "class");
    expect(runOver?.menu?.map((item) => item.token)).toEqual(["detail", "primitives", "points", "vertices"]);
    expect(runOver?.default).toBe("points");
    expect(parms.find((parm) => parm.name === "snippet")?.kind).toBe("string");
  });

  it("stops an endless loop at the wrangle's loop limit and outputs its input", () => {
    const quad = quadFixture();
    const result = wrangle([quad], { class: "detail", snippet: "while (1) {}" });
    expect(result.geometry).toBe(quad);
    expect(result.problems.map((p) => p.message).join("\n")).toContain(`loop limit reached (${WRANGLE_LOOP_LIMIT} iterations)`);
  });

  it("runs the default snippet over points, leaving the input unchanged", () => {
    const quad = quadFixture();
    const before = fingerprint(quad);
    const { geometry, problems } = attribWrangle.run([quad], { class: "points", snippet: "@P.y += 0.1;" });
    expect(problems).toEqual([]);
    expect(Array.from(positions(geometry).values).filter((_, i) => i % 3 === 1)).toEqual(
      [0.1, 0.1, 0.1, 0.1].map(Math.fround),
    );
    expectUnchanged(quad, before);
  });

  it("runs over primitives and the detail by the class menu", () => {
    const cube = cubeFixture();
    const prims = wrangle([cube], { class: "primitives", snippet: "i@id = @primnum;" });
    const id = getAttribute(prims.geometry, "primitive", "id");
    expect(id?.type === "int" ? Array.from(id.values) : undefined).toEqual([0, 1, 2, 3, 4, 5]);

    const detail = wrangle([cube], { class: "detail", snippet: "i@count = @numpt;" });
    const count = getAttribute(detail.geometry, "detail", "count");
    expect(count?.type === "int" ? count.values[0] : undefined).toBe(8);
  });

  it("returns compile errors with line and column and outputs the input unchanged", () => {
    const grid = gridFixture(3, 3);
    const before = fingerprint(grid);
    const { geometry, problems } = wrangle([grid], { snippet: "@P.y += 1;\nfloat x = nope;" });
    expect(geometry).toBe(grid);
    expect(problems[0]?.severity).toBe("error");
    expect(problems[0]?.range?.start.line).toBe(2);
    expect(problems[0]?.range?.start.column).toBe(11);
    expectUnchanged(grid, before);
  });

  it("returns printf output as the log", () => {
    const { log, problems } = wrangle([quadFixture()], { class: "detail", snippet: 'printf("n=%d\\n", @numpt);' });
    expect(problems).toEqual([]);
    expect(log).toEqual(["n=4"]);
  });

  it("reads its own parms with ch()", () => {
    const { geometry, problems } = wrangle([quadFixture()], { snippet: 's@c = chs("class");' });
    expect(problems.filter((p) => p.severity === "error")).toEqual([]);
    const c = getAttribute(geometry, "point", "c");
    expect(c?.type === "string" ? c.strings[c.indices[0] ?? 0] : undefined).toBe("points");
  });

  it("reads a second input, and warns when an optional input is not connected", () => {
    const quad = quadFixture();
    const lifted = wrangle([quad], { snippet: "@P.y = 5;" }).geometry;
    const read = wrangle([quad, lifted], { snippet: "@P.y = v@opinput1_P.y;" });
    expect(positions(read.geometry).values[1]).toBe(5);

    const missing = wrangle([quad, undefined, undefined], { snippet: "@P.y = v@opinput2_P.y;" });
    expect(missing.problems.map((p) => p.severity)).toEqual(["warning"]);
  });

  it("reports a missing first input without throwing", () => {
    const { geometry, problems } = wrangle([], { snippet: "@P.y = 1;" });
    expect(geometry.points.count).toBe(0);
    expect(problems.map((p) => p.severity)).toEqual(["error"]);
  });
});

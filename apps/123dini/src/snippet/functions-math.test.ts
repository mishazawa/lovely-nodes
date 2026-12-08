import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { errorsOf, pointValue, rounded } from "./snippet.test-helpers.js";

describe("fit", () => {
  it.each([
    ["fit(5, 0, 10, 0, 1)", 0.5],
    ["fit(0.25, 0, 1, 10, 20)", 12.5],
    ["fit(0.25, 0, 1, 20, 10)", 17.5],
    ["fit(3, 4, 2, 0, 1)", 0.5],
    ["fit(-1, 0, 1, 10, 20)", 10],
    ["fit(2, 0, 1, 10, 20)", 20],
    ["fit(5, 4, 2, 0, 1)", 0],
  ])("%s", (expression, expected) => {
    expect(rounded(pointValue(`f@x = ${expression};`, "x"))).toEqual([expected]);
  });

  it("an old range of zero width gives the middle of the new one", () => {
    // houdini-check
    expect(pointValue("f@x = fit(1, 3, 3, 10, 20);", "x")).toEqual([15]);
  });

  it("fits vectors component by component", () => {
    expect(pointValue("v@v = fit({0.5, 2, -1}, {0, 0, 0}, {1, 1, 1}, {0, 10, 100}, {10, 20, 200});", "v")).toEqual([5, 20, 100]);
    expect(pointValue("u@v = fit(set(1, 2), set(0, 0), set(2, 4), set(0, 0), set(1, 1));", "v")).toEqual([0.5, 0.5]);
  });

  it("does not mix vectors and floats", () => {
    expect(errorsOf("v@v = fit(@P, 0, 1, 0, 2);")[0]).toMatch(/^no version of fit\(\) takes \(vector, int, int, int, int\)/);
  });

  it("works in a parm expression", () => {
    expect(evaluateExpression("fit(5, 0, 10, 0, 1)")).toEqual({ ok: true, value: { type: "float", value: 0.5 }, problems: [] });
  });
});

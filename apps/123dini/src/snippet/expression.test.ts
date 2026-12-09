import { describe, expect, it } from "vitest";
import { evaluateExpression, type ExpressionResult } from "./expression.js";

function valueOf(result: ExpressionResult): unknown {
  if (!result.ok) throw new Error(result.problems.map((p) => p.message).join("; "));
  return result.value;
}

function errorsOf(result: ExpressionResult): string[] {
  return result.problems.filter((p) => p.severity === "error").map((p) => p.message);
}

describe("evaluateExpression", () => {
  it("gives ints, floats and strings with their type", () => {
    expect(valueOf(evaluateExpression("7 / 2"))).toEqual({ type: "int", value: 3 });
    expect(valueOf(evaluateExpression("7.0 / 2"))).toEqual({ type: "float", value: 3.5 });
    expect(valueOf(evaluateExpression('"box" + "1"'))).toEqual({ type: "string", value: "box1" });
  });

  it("knows the math.h macros, casts, ternaries and core functions", () => {
    expect(valueOf(evaluateExpression("M_PI > 3 ? int(2.9) : 0"))).toEqual({ type: "int", value: 2 });
    expect(valueOf(evaluateExpression('len("abc") * 2'))).toEqual({ type: "int", value: 6 });
    expect(valueOf(evaluateExpression("vector(1.5).y + 1"))).toEqual({ type: "float", value: 2.5 });
  });

  it("reads float literals written with an exponent and negated", () => {
    expect(valueOf(evaluateExpression("(-1e+21) * 2"))).toEqual({ type: "float", value: -2e21 });
    expect(valueOf(evaluateExpression("5e-7 * 2"))).toEqual({ type: "float", value: 1e-6 });
  });

  it("refuses a value that is not an int, a float or a string", () => {
    expect(errorsOf(evaluateExpression("set(1, 2, 3)"))).toEqual(["a parm expression gives an int, a float or a string, not vector"]);
  });

  it("refuses attributes and ch(): there is no geometry, and parms are read with (ch path)", () => {
    expect(errorsOf(evaluateExpression("@P.x"))).toEqual(["attributes (@name) cannot be used in a parm expression"]);
    expect(errorsOf(evaluateExpression('ch("scale") * 2'))).toEqual([
      "ch() cannot be used in a parm expression; write (ch name) to read a parm",
    ]);
  });

  it("refuses statements, empty text and anything after the expression", () => {
    expect(errorsOf(evaluateExpression(""))).toEqual(["the expression is empty"]);
    expect(evaluateExpression("1 + 2;").ok).toBe(false);
    expect(evaluateExpression("1 2").ok).toBe(false);
    expect(evaluateExpression("x = 1").ok).toBe(false);
  });

  it("reports problems with ranges in the text", () => {
    const result = evaluateExpression("1 + foo");
    expect(result.ok).toBe(false);
    expect(result.problems[0]?.range.start.column).toBe(5);
  });
});

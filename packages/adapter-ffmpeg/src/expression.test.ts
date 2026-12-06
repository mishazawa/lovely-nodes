import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";

describe("evaluateExpression", () => {
  it("reads numbers, decimals and exponents", () => {
    expect(evaluateExpression("320", {})).toBe(320);
    expect(evaluateExpression("0.5", {})).toBe(0.5);
    expect(evaluateExpression(".25", {})).toBe(0.25);
    expect(evaluateExpression("1e3", {})).toBe(1000);
  });

  it("applies + - * / with the usual precedence, left to right", () => {
    expect(evaluateExpression("2+3*4", {})).toBe(14);
    expect(evaluateExpression("10-4-3", {})).toBe(3);
    expect(evaluateExpression("12/3/2", {})).toBe(2);
    expect(evaluateExpression("(2+3)*4", {})).toBe(20);
  });

  it("handles unary signs, including scale's -1 and -2", () => {
    expect(evaluateExpression("-2", {})).toBe(-2);
    expect(evaluateExpression("-(1+2)", {})).toBe(-3);
    expect(evaluateExpression("4*-2", {})).toBe(-8);
    expect(evaluateExpression("+3", {})).toBe(3);
  });

  it("substitutes variables", () => {
    const variables = { iw: 320, ih: 240, ow: 160 };
    expect(evaluateExpression("iw/2", variables)).toBe(160);
    expect(evaluateExpression("(iw-ow)/2", variables)).toBe(80);
    expect(evaluateExpression(" ih / 2 ", variables)).toBe(120);
  });

  it("is undefined for unknown variables, functions and operators it doesn't cover", () => {
    expect(evaluateExpression("oh*2", { iw: 320 })).toBeUndefined();
    expect(evaluateExpression("min(iw,320)", { iw: 640 })).toBeUndefined();
    expect(evaluateExpression("2^3", {})).toBeUndefined();
    expect(evaluateExpression("6dB", {})).toBeUndefined();
  });

  it("is undefined for malformed text and non-finite results", () => {
    expect(evaluateExpression("", {})).toBeUndefined();
    expect(evaluateExpression("(1+2", {})).toBeUndefined();
    expect(evaluateExpression("1+", {})).toBeUndefined();
    expect(evaluateExpression("1 2", {})).toBeUndefined();
    expect(evaluateExpression("1/0", {})).toBeUndefined();
  });
});

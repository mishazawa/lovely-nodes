import { describe, expect, it } from "vitest";
import { evaluateCondition, parseIntegerConstant } from "./preprocess-expr.js";
import { CODE, tokenizeLine } from "./preprocess-tokens.js";

function evaluate(expression: string): bigint | string {
  const result = evaluateCondition(tokenizeLine(expression, 1, CODE).tokens, expression.length + 1);
  return result.type === "value" ? result.value : result.message;
}

describe("evaluateCondition", () => {
  it("evaluates every operator", () => {
    expect(evaluate("!0 + !5 + ~0")).toBe(0n);
    expect(evaluate("7 * 3 / 2 % 4")).toBe(2n);
    expect(evaluate("-7 / 2")).toBe(-3n);
    expect(evaluate("-7 % 2")).toBe(-1n);
    expect(evaluate("1 < 2 && 2 > 1 && 2 <= 2 && 3 >= 3 && 1 == 1 && 1 != 2")).toBe(1n);
    expect(evaluate("6 & 3 | 8 ^ 1")).toBe(11n);
    expect(evaluate("0 || 0")).toBe(0n);
    expect(evaluate("1 << 4 >> 2")).toBe(4n);
    expect(evaluate("0 ? 1 : 2")).toBe(2n);
    expect(evaluate("((2))")).toBe(2n);
    expect(evaluate("unknown + 1")).toBe(1n);
  });

  it("uses C precedence", () => {
    expect(evaluate("1 + 2 * 3")).toBe(7n);
    expect(evaluate("1 || 0 && 0")).toBe(1n);
    expect(evaluate("1 | 2 == 2")).toBe(1n);
  });

  // houdini-check: the vcc docs say #if is evaluated "left to right, unlike ANSI C".
  // Left to right, `2 + 3 * 4 == 14` is ((2 + 3) * 4) == 14, false; with C precedence
  // it is (2 + 12) == 14, true. We chose C precedence (see preprocess-expr.ts).
  it("houdini-check: precedence where left-to-right evaluation would differ", () => {
    expect(evaluate("2 + 3 * 4 == 14")).toBe(1n);
  });

  it("does not evaluate the unused side of && || ?:", () => {
    expect(evaluate("0 && 1 / 0")).toBe(0n);
    expect(evaluate("1 || 1 % 0")).toBe(1n);
    expect(evaluate("1 ? 2 : 1 / 0")).toBe(2n);
  });

  it("reports errors as data", () => {
    expect(evaluate("1 / 0")).toBe("division by zero in #if");
    expect(evaluate("(1")).toBe("missing ')' in #if expression");
    expect(evaluate("1 2")).toBe("unexpected '2' in #if expression");
    expect(evaluate("1 +")).toBe("unexpected end of #if expression");
    expect(evaluate('"a"')).toBe("unexpected '\"a\"' in #if");
    expect(evaluate("1 = 1")).toBe("unexpected '=' in #if");
    expect(evaluate("2.0")).toBe("floating-point value '2.0' in #if: only integers are allowed");
    expect(evaluate("")).toBe("#if with no expression");
  });
});

describe("parseIntegerConstant", () => {
  it("reads decimal, hex, binary, octal, separators and suffixes", () => {
    expect(parseIntegerConstant("42")).toBe(42n);
    expect(parseIntegerConstant("0x1F")).toBe(31n);
    expect(parseIntegerConstant("0b101")).toBe(5n);
    expect(parseIntegerConstant("017")).toBe(15n);
    expect(parseIntegerConstant("0")).toBe(0n);
    expect(parseIntegerConstant("1_000_000")).toBe(1000000n);
    expect(parseIntegerConstant("10UL")).toBe(10n);
    expect(parseIntegerConstant("09")).toBeUndefined();
    expect(parseIntegerConstant("1.5")).toBeUndefined();
  });
});

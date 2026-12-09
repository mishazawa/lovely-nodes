import { describe, expect, it } from "vitest";
import { formatG, formatPrintf } from "./format.js";

describe("formatPrintf", () => {
  it("integer conversions truncate", () => {
    expect(formatPrintf("%d|%i|%5d|%-5d|%05d|%+d", [3.9, -3.9, 42, 42, -42, 7])).toBe("3|-3|   42|42   |-0042|+7");
    expect(formatPrintf("%x %X %o %c", [255, 255, 8, 65])).toBe("ff FF 10 A");
  });

  it("float conversions", () => {
    expect(formatPrintf("%f %.2f %8.3f %e %.1E", [1.5, 3.14159, -2.5, 12345.678, 0.000123])).toBe(
      "1.500000 3.14   -2.500 1.234568e+04 1.2E-04",
    );
  });

  it("%g as C prints it", () => {
    expect(formatPrintf("%g %g %g %g %g %g", [0.5, 100000, 1000000, 0.0001, 0.00001, 1 / 3])).toBe(
      "0.5 100000 1e+06 0.0001 1e-05 0.333333",
    );
    expect(formatPrintf("%.3g %#g", [3.14159, 1])).toBe("3.14 1.00000");
  });

  it("strings, precision, %%", () => {
    expect(formatPrintf("%s|%.2s|%6s|100%%", ["abc", "abc", "ab"])).toBe("abc|ab|    ab|100%");
  });

  it("vectors print as {a,b,c} with the conversion per component", () => {
    expect(formatPrintf("%g", [[1, 2.5, -3]])).toBe("{1,2.5,-3}");
    expect(formatPrintf("%.1f", [[1, 2]])).toBe("{1.0,2.0}");
    expect(formatPrintf("%d", [[1.7, 2.2]])).toBe("{1,2}");
  });

  it("a missing argument prints nothing; extra arguments are ignored", () => {
    expect(formatPrintf("a%db", [])).toBe("ab");
    expect(formatPrintf("x", [1, 2])).toBe("x");
  });

  it("nan and infinities", () => {
    expect(formatG(NaN)).toBe("nan");
    expect(formatG(-Infinity)).toBe("-inf");
    expect(formatPrintf("%f", [Infinity])).toBe("inf");
  });
});

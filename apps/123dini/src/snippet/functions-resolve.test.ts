import { describe, expect, it } from "vitest";
import type { Overload } from "./functions.js";
import { resolveOverload } from "./functions-resolve.js";
import { FLOAT, INT, STRING, VECTOR, VECTOR4, type Type } from "./types.js";

const sig = (params: Type[], returns: Type, variadic = false): Overload => ({ params, returns, variadic, emit: () => "" });

describe("resolveOverload", () => {
  const fInt = sig([INT], INT);
  const fFloat = sig([FLOAT], FLOAT);
  const fFloatVec = sig([FLOAT], VECTOR);

  it("an exact match beats one with conversions", () => {
    expect(resolveOverload([fFloat, fInt], [INT])).toEqual({ type: "found", overload: fInt });
    expect(resolveOverload([fFloat, fInt], [FLOAT])).toEqual({ type: "found", overload: fFloat });
  });

  it("int converts to float", () => {
    expect(resolveOverload([fFloat], [INT])).toEqual({ type: "found", overload: fFloat });
  });

  it("fewest conversions win", () => {
    const two = sig([FLOAT, FLOAT], FLOAT);
    const one = sig([INT, FLOAT], FLOAT);
    expect(resolveOverload([two, one], [INT, INT])).toEqual({ type: "found", overload: one });
  });

  it("the expected type breaks a tie between return types", () => {
    expect(resolveOverload([fFloat, fFloatVec], [FLOAT], VECTOR)).toEqual({ type: "found", overload: fFloatVec });
    expect(resolveOverload([fFloat, fFloatVec], [FLOAT])).toEqual({ type: "ambiguous", candidates: [fFloat, fFloatVec] });
    expect(resolveOverload([fFloat, fFloatVec], [FLOAT], VECTOR4)).toEqual({ type: "ambiguous", candidates: [fFloat, fFloatVec] });
  });

  it("an int context takes the float overload when there is no int one", () => {
    // houdini-check
    expect(resolveOverload([fFloat, fFloatVec], [FLOAT], INT)).toEqual({ type: "found", overload: fFloat });
  });

  it("no match", () => {
    expect(resolveOverload([fInt], [STRING])).toEqual({ type: "none", candidates: [fInt] });
    expect(resolveOverload([fInt], [])).toEqual({ type: "none", candidates: [fInt] });
  });

  it("variadic overloads take extra arguments of any type", () => {
    const printf = sig([STRING], INT, true);
    expect(resolveOverload([printf], [STRING, VECTOR, INT])).toEqual({ type: "found", overload: printf });
    expect(resolveOverload([printf], [STRING])).toEqual({ type: "found", overload: printf });
  });
});

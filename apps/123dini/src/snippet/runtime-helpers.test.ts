import { describe, expect, it } from "vitest";
import { atoi, fmod, ftoi, idiv, imod, strlen } from "./runtime-scalar.js";
import { diag, matmul, mresize, resize, setc, vec3mat4, vecmat } from "./runtime-vector.js";

describe("runtime helpers", () => {
  it("int division and remainder", () => {
    expect([idiv(7, 2), idiv(-7, 2), idiv(1, 0), idiv(-2147483648, -1)]).toEqual([3, -3, 0, -2147483648]);
    expect([imod(-7, 3), imod(7, -3), imod(-7, -3), imod(7, 0)]).toEqual([2, -2, -1, 0]);
  });

  it("float remainder has the sign of the right operand", () => {
    expect([fmod(5.5, 2), fmod(-5.5, 2), fmod(5.5, -2), fmod(1, 0)]).toEqual([1.5, 0.5, -0.5, 0]);
  });

  it("float to int truncates; NaN and infinities give 0", () => {
    expect([ftoi(2.9), ftoi(-2.9), ftoi(NaN), ftoi(Infinity)]).toEqual([2, -2, 0, 0]);
    expect([atoi("12ab"), atoi("x"), atoi(" -3")]).toEqual([12, 0, -3]);
  });

  it("resizing pads vectors with {0,0,0,1} and matrices with the identity", () => {
    expect(resize([1, 2], 4)).toEqual([1, 2, 0, 1]);
    expect(resize([1, 2, 3, 4], 3)).toEqual([1, 2, 3]);
    expect(mresize([1, 2, 3, 4], 2, 3)).toEqual([1, 2, 0, 3, 4, 0, 0, 0, 1]);
    expect(diag(2, 2)).toEqual([2, 0, 0, 2]);
  });

  it("row vectors times row-major matrices", () => {
    expect(matmul([1, 2, 3, 4], [5, 6, 7, 8], 2)).toEqual([19, 22, 43, 50]);
    expect(vecmat([1, 1], [1, 2, 3, 4], 2)).toEqual([4, 6]);
    expect(vec3mat4([1, 2, 3], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1])).toEqual([6, 8, 10]);
  });

  it("setc copies", () => {
    const a = [1, 2, 3];
    expect(setc(a, 1, 9)).toEqual([1, 9, 3]);
    expect(a).toEqual([1, 2, 3]);
  });

  it("strlen counts UTF-8 bytes", () => {
    expect([strlen(""), strlen("ab"), strlen("é"), strlen("€"), strlen("😀")]).toEqual([0, 2, 2, 3, 4]);
  });
});

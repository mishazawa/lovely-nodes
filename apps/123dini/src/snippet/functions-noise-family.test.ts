import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import { curlnoise, curlxnoise } from "./runtime-curl.js";
import { noise, pnoise, vpnoise } from "./runtime-noise.js";
import { onoise, snoise, vonoise, vsnoise } from "./runtime-snoise.js";
import { vxnoise, xnoise } from "./runtime-xnoise.js";
import { errorsOf, pointValue, typeOfLast } from "./snippet.test-helpers.js";

/** Positions scattered over a few units, never on the lattice. */
function samples(dimensions: number, count: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < count; i++) {
    out.push(Array.from({ length: dimensions }, (_, d) => Math.sin(i * 12.9898 + d * 78.233) * 37.5));
  }
  return out;
}

/** Low, high and mean of `f` over the samples. */
function spread(f: (p: number[]) => number, dimensions: number, count = 4000): { low: number; high: number; mean: number } {
  let low = Infinity;
  let high = -Infinity;
  let sum = 0;
  for (const p of samples(dimensions, count)) {
    const v = f(p);
    low = Math.min(low, v);
    high = Math.max(high, v);
    sum += v;
  }
  return { low, high, mean: sum / count };
}

describe("xnoise (the helper)", () => {
  it.each([1, 2, 3, 4])("stays in 0 … 1 around 0.5 in %i dimensions", (dimensions) => {
    const { low, high, mean } = spread((p) => xnoise(p), dimensions);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
    expect(mean).toBeCloseTo(0.5, 1);
    expect(high - low).toBeGreaterThan(0.4);
  });

  it("is deterministic, smooth, and has unrelated vector channels", () => {
    expect(xnoise([1.3, 2.7, -4.1])).toBe(xnoise([1.3, 2.7, -4.1]));
    expect(Math.abs(xnoise([0.4, 1.2, 3.3]) - xnoise([0.402, 1.2, 3.3]))).toBeLessThan(0.02);
    const [x, y, z] = vxnoise([0.3, 0.6, 0.9]);
    expect(x).toBe(xnoise([0.3, 0.6, 0.9]));
    expect(x).not.toBe(y);
    expect(y).not.toBe(z);
    expect(xnoise([NaN, 0.5])).toBe(xnoise([0, 0.5]));
  });
});

describe("onoise and snoise (the helpers)", () => {
  it("onoise stays in -1 … 1 around 0, snoise in -1.7 … 1.7 around 0", () => {
    const o = spread((p) => onoise(p), 3);
    expect(o.low).toBeGreaterThanOrEqual(-1);
    expect(o.high).toBeLessThanOrEqual(1);
    expect(o.mean).toBeCloseTo(0, 1);
    expect(o.high - o.low).toBeGreaterThan(1);
    const s = spread((p) => snoise(p), 3);
    expect(s.low).toBeGreaterThanOrEqual(-1.7);
    expect(s.high).toBeLessThanOrEqual(1.7);
    expect(s.mean).toBeCloseTo(0, 1);
    expect(s.high - s.low).toBeGreaterThan(1.5);
  });

  it("are deterministic and smooth, with unrelated vector channels", () => {
    for (const f of [onoise, snoise]) {
      expect(f([1.3, 2.7, -4.1])).toBe(f([1.3, 2.7, -4.1]));
      expect(Math.abs(f([0.4, 1.2, 3.3]) - f([0.401, 1.2, 3.3]))).toBeLessThan(0.02);
    }
    for (const f of [vonoise, vsnoise]) {
      const [x, y, z] = f([0.3, 0.6, 0.9]);
      expect(x).not.toBe(y);
      expect(y).not.toBe(z);
    }
  });

  it("repeat with whole-cell periods, also with turbulence", () => {
    for (const f of [onoise, snoise]) {
      expect(f([0.3 + 4, 0.6 + 5, 0.9 + 6], [4, 5, 6])).toBeCloseTo(f([0.3, 0.6, 0.9], [4, 5, 6]), 10);
      expect(f([0.3 + 4, 0.6, 0.9], [4, 0, 0], 4, 0.5, 1)).toBeCloseTo(f([0.3, 0.6, 0.9], [4, 0, 0], 4, 0.5, 1), 10);
      // A period of 0 is no period.
      expect(f([0.3, 0.6, 0.9], [0, 0, 0])).toBe(f([0.3, 0.6, 0.9]));
    }
  });

  it("turbulence adds detail and keeps the range; atten bends the value", () => {
    // houdini-check: the meaning of turbulence, rough and atten.
    const p = [0.37, 1.21, 2.53];
    expect(onoise(p, [], 1, 0.5, 1)).toBe(onoise(p));
    expect(onoise(p, [], 4, 0.5, 1)).not.toBe(onoise(p));
    const t = spread((q) => snoise(q, [], 6, 0.7, 1), 3, 1000);
    expect(t.low).toBeGreaterThanOrEqual(-1.7);
    expect(t.high).toBeLessThanOrEqual(1.7);
    const plain = onoise(p);
    expect(Math.sign(onoise(p, [], 1, 0.5, 2))).toBe(Math.sign(plain));
    expect(Math.abs(onoise(p, [], 1, 0.5, 2))).toBeCloseTo(plain * plain, 10);
    // Bad values are clamped, never thrown.
    expect(Number.isFinite(onoise(p, [], -3, NaN, -1))).toBe(true);
    expect(Number.isFinite(snoise(p, [], 1e9, 2, 0))).toBe(true);
  });
});

describe("pnoise (the helper)", () => {
  it("repeats every period, in each dimension", () => {
    expect(pnoise([0.3 + 4], [4])).toBeCloseTo(pnoise([0.3], [4]), 12);
    expect(pnoise([0.3 - 8], [4])).toBeCloseTo(pnoise([0.3], [4]), 12);
    expect(pnoise([0.3 + 4, 0.7 + 5], [4, 5])).toBeCloseTo(pnoise([0.3, 0.7], [4, 5]), 12);
    expect(pnoise([0.3 + 2, 0.7 + 3, 0.1 + 4], [2, 3, 4])).toBeCloseTo(pnoise([0.3, 0.7, 0.1], [2, 3, 4]), 12);
    expect(pnoise([0.3, 0.7, 0.1, 0.9 + 3], [0, 0, 0, 3])).toBeCloseTo(pnoise([0.3, 0.7, 0.1, 0.9], [0, 0, 0, 3]), 12);
    const v = vpnoise([0.3 + 2, 0.7, 0.1], [2, 0, 0]);
    vpnoise([0.3, 0.7, 0.1], [2, 0, 0]).forEach((x, i) => expect(v[i]).toBeCloseTo(x, 12));
  });

  it("is noise with no period, stays in 0 … 1, and floors a fractional period", () => {
    expect(pnoise([0.3, 0.7, 0.1], [0, 0, 0])).toBe(noise([0.3, 0.7, 0.1]));
    const { low, high } = spread((p) => pnoise(p, [3, 3, 3]), 3);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
    expect(pnoise([0.3, 0.7, 0.1], [2.9, 0, 0])).toBe(pnoise([0.3, 0.7, 0.1], [2, 0, 0]));
  });
});

describe("curlnoise and curlxnoise (the helpers)", () => {
  /** Numerical divergence of `f` at `p`, and the size of its derivatives there. */
  function divergence(f: (p: number[]) => number[], p: number[]): { div: number; scale: number } {
    const h = 1e-3;
    let div = 0;
    let scale = 0;
    for (let axis = 0; axis < 3; axis++) {
      const forward = p.slice();
      const backward = p.slice();
      forward[axis] = (forward[axis] as number) + h;
      backward[axis] = (backward[axis] as number) - h;
      const fw = f(forward);
      const bw = f(backward);
      for (let c = 0; c < 3; c++) scale = Math.max(scale, Math.abs(((fw[c] as number) - (bw[c] as number)) / (2 * h)));
      div += ((fw[axis] as number) - (bw[axis] as number)) / (2 * h);
    }
    return { div, scale };
  }

  it.each([
    ["curlnoise", curlnoise],
    ["curlxnoise", curlxnoise],
  ] as const)("%s is divergence-free (numerically), not zero, and deterministic", (_, f) => {
    for (const p of samples(3, 20)) {
      const { div, scale } = divergence(f, p);
      expect(Math.abs(div)).toBeLessThan(1e-3 * Math.max(1, scale));
    }
    const v = f([0.3, 0.6, 0.9]);
    expect(v).toEqual(f([0.3, 0.6, 0.9]));
    expect(Math.hypot(...v)).toBeGreaterThan(0);
    // A vector4's fourth component moves the field.
    expect(f([0.3, 0.6, 0.9, 0.5])).not.toEqual(f([0.3, 0.6, 0.9, 0.0]));
  });
});

describe("the noise family (in a snippet)", () => {
  const P = "{0.5, 1.5, 2.5}";
  const p = [0.5, 1.5, 2.5];

  it("xnoise takes a float, two floats, a vector or a vector4, float or vector by context", () => {
    expect(pointValue("f@n = xnoise(0.3);", "n")).toEqual([Math.fround(xnoise([0.3]))]);
    expect(pointValue("f@n = xnoise(0.3, 1.7);", "n")).toEqual([Math.fround(xnoise([0.3, 1.7]))]);
    expect(pointValue(`f@n = xnoise(${P});`, "n")).toEqual([Math.fround(xnoise(p))]);
    expect(pointValue("f@n = xnoise({0.5, 1.5, 2.5, 3.5});", "n")).toEqual([Math.fround(xnoise([0.5, 1.5, 2.5, 3.5]))]);
    expect(pointValue(`v@c = xnoise(${P});`, "c")).toEqual(vxnoise(p).map(Math.fround));
  });

  it("onoise and snoise take each SideFX form", () => {
    for (const [name, f, vf] of [
      ["onoise", onoise, vonoise],
      ["snoise", snoise, vsnoise],
    ] as const) {
      expect(pointValue(`f@n = ${name}(${P});`, "n")).toEqual([Math.fround(f(p))]);
      expect(pointValue(`v@c = ${name}(${P});`, "c")).toEqual(vf(p).map(Math.fround));
      expect(pointValue(`f@n = ${name}(${P}, 3, 0.5, 1);`, "n")).toEqual([Math.fround(f(p, [], 3, 0.5, 1))]);
      expect(pointValue(`f@n = ${name}(${P}, 4, 4, 4);`, "n")).toEqual([Math.fround(f(p, [4, 4, 4]))]);
      expect(pointValue(`f@n = ${name}(${P}, 4, 4, 4, 2, 0.6, 1.5);`, "n")).toEqual([Math.fround(f(p, [4, 4, 4], 2, 0.6, 1.5))]);
      expect(pointValue(`v@c = ${name}(${P}, 4, 4, 4, 2, 0.6, 1.5);`, "c")).toEqual(vf(p, [4, 4, 4], 2, 0.6, 1.5).map(Math.fround));
    }
  });

  it("pnoise takes each SideFX form", () => {
    expect(pointValue("f@n = pnoise(0.3, 4);", "n")).toEqual([Math.fround(pnoise([0.3], [4]))]);
    expect(pointValue("f@n = pnoise(0.3, 1.7, 4, 5);", "n")).toEqual([Math.fround(pnoise([0.3, 1.7], [4, 5]))]);
    expect(pointValue(`f@n = pnoise(${P}, 2, 3, 4);`, "n")).toEqual([Math.fround(pnoise(p, [2, 3, 4]))]);
    expect(pointValue("f@n = pnoise({0.5, 1.5, 2.5, 3.5}, 2, 3, 4, 5);", "n")).toEqual([
      Math.fround(pnoise([0.5, 1.5, 2.5, 3.5], [2, 3, 4, 5])),
    ]);
    expect(pointValue(`f@n = pnoise(${P}, {2, 3, 4});`, "n")).toEqual([Math.fround(pnoise(p, [2, 3, 4]))]);
    expect(pointValue("f@n = pnoise({0.5, 1.5, 2.5, 3.5}, {2, 3, 4, 5});", "n")).toEqual([
      Math.fround(pnoise([0.5, 1.5, 2.5, 3.5], [2, 3, 4, 5])),
    ]);
    expect(pointValue(`v@c = pnoise(${P}, 2, 3, 4);`, "c")).toEqual(vpnoise(p, [2, 3, 4]).map(Math.fround));
  });

  it("curlnoise and curlxnoise take a vector or a vector4 and give a vector", () => {
    expect(pointValue(`v@c = curlnoise(${P});`, "c")).toEqual(curlnoise(p).map(Math.fround));
    expect(pointValue("v@c = curlxnoise({0.5, 1.5, 2.5, 3.5});", "c")).toEqual(curlxnoise([0.5, 1.5, 2.5, 3.5]).map(Math.fround));
    expect(typeOfLast(`curlnoise(${P});`)).toBe("vector");
  });

  it("is ambiguous with no context, and leaves its arguments unchanged", () => {
    expect(errorsOf(`printf('%g', snoise(${P}));`)[0]).toMatch(/^ambiguous call snoise\(vector\)/);
    expect(errorsOf("f@n = snoise(0.5);").length).toBeGreaterThan(0);
    expect(pointValue("vector q = {0.5, 1.5, 2.5}; v@c = curlnoise(q); f@n = onoise(q); v@q = q;", "q")).toEqual(p);
  });

  it("works in a parm expression", () => {
    for (const [text, value] of [
      ["float(xnoise(0.3))", xnoise([0.3])],
      ["float(pnoise(0.3, 4))", pnoise([0.3], [4])],
      ["float(onoise({0.5, 1.5, 2.5}))", onoise(p)],
      ["float(snoise({0.5, 1.5, 2.5}))", snoise(p)],
      ["curlnoise({0.5, 1.5, 2.5}).x", curlnoise(p)[0] as number],
    ] as const) {
      expect(evaluateExpression(text)).toEqual({ ok: true, value: { type: "float", value }, problems: [] });
    }
  });
});

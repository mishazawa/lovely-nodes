// The speed benchmark (stage 6, #29): a grid of a million points through the steps a
// cook and a redraw take, timed in Node. Skipped in `npm test`; `npm run bench` runs it
// and prints a table. The numbers to hold are in docs/benchmark.md. It fails when a step
// takes more than three times the target: CI runs it as its own job on shared runners,
// slow and noisy, so the limit catches a step that got several times slower, not a few
// percent (#107).
import { describe, expect, it } from "vitest";
import { geometryEdges, type Geometry } from "../geometry/index.js";
import { attribWrangle, grid, normal, xform, type Operation, type Parms } from "../operations/index.js";
import { meshBuffers } from "../viewport/index.js";

/** Rows × columns of the benchmark grid: a million points, about a million quads. */
const SIDE = 1000;
const RUNS = 3;
/** No step above this on a million points (docs/benchmark.md, "To hold"). */
const TARGET_MS = 250;
/** What fails the benchmark: loose, for slow shared CI runners. */
const LIMIT_MS = 3 * TARGET_MS;

function run(operation: Operation, inputs: readonly (Geometry | undefined)[], parms: Parms): Geometry {
  const declared = Object.fromEntries(operation.declaration.parms.map((parm) => [parm.name, parm.default]));
  const result = operation.run(inputs, { ...declared, ...parms });
  if (result.geometry === undefined) throw new Error(`${operation.declaration.name} gave no geometry`);
  return result.geometry;
}

/** The median of `RUNS` timed calls, in milliseconds. */
function time(step: () => unknown): number {
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    step();
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[Math.floor(RUNS / 2)] as number;
}

/** Set by `npm run bench`; the app has no Node types, so `process` is reached through globalThis. */
const benchRequested = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env["BENCH"] !== undefined;

describe.skipIf(!benchRequested)("speed benchmark", () => {
  it(`cooks and builds buffers for a ${SIDE}×${SIDE} grid`, () => {
    const gridParms = { rows: SIDE, cols: SIDE, sizex: 100, sizey: 100 };
    const snippet = "@P.y += sin(@P.x) * cos(@P.z);";
    const source = run(grid, [], gridParms);
    const moved = run(xform, [source], { ty: 1, ry: 30 });
    const waved = run(attribWrangle, [moved], { snippet });
    const rows: Record<string, number> = {
      Grid: time(() => run(grid, [], gridParms)),
      Transform: time(() => run(xform, [source], { ty: 1, ry: 30 })),
      "Attribute Wrangle": time(() => run(attribWrangle, [moved], { snippet })),
      Normal: time(() => run(normal, [waved], {})),
      "viewport buffers": time(() => meshBuffers(waved)),
      edges: time(() => geometryEdges({ ...waved })),
    };
    console.log(`\n${source.points.count} points, ${source.primitives.count} primitives; median of ${RUNS} runs, ms`);
    console.table(Object.fromEntries(Object.entries(rows).map(([step, ms]) => [step, Math.round(ms)])));
    expect(source.points.count).toBe(SIDE * SIDE);
    const tooSlow = Object.entries(rows).filter(([, ms]) => ms > LIMIT_MS);
    expect(tooSlow.map(([step, ms]) => `${step}: ${Math.round(ms)} ms`), `steps above ${LIMIT_MS} ms`).toEqual([]);
  }, 300_000);
});

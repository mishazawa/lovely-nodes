# Speed benchmark

Stage 6 of the roadmap (#29): a million points cook and draw without freezing the page.

`npm run bench:123dini` (at the repository root) runs `src/app/speed.bench.test.ts` in Node (skipped in `npm test`): a Grid of 1000 × 1000 points (998 001 quads) through Transform, an Attribute Wrangle (`@P.y += sin(@P.x) * cos(@P.z);`) and Normal, then the viewport's buffers (`meshBuffers`) and the edge list (`geometryEdges`). Each step is timed alone, median of 3 runs, in milliseconds.

## Numbers

Apple M1 Pro, Node 26. Times vary by machine; compare runs on one machine.

| Step | Baseline (2026-12-08) | Faster buffers (2026-12-08) | Buffers under target (2026-12-08) |
|---|---:|---:|---:|
| Grid | 25 | 28 | 25 |
| Transform | 8 | 8 | 8 |
| Attribute Wrangle | 62 | 65 | 61 |
| Normal | 1378 | 221 | 215 |
| viewport buffers | 1270 | 332 | 238 |
| edges | 467 | 73 | 64 |

Faster buffers: edges sorted by a counting sort instead of a Set of keys, quads split without the general ear clipping, polygon normals and vertex weights computed once per Normal, plain loops in place of `Math.hypot` and per-item lists.

Buffers under target (#107): the buffers walk the polygons once, and each polygon's flat normal serves both its triangulation (`triangulateFacing`) and its corners, where it was computed twice; triangles are written straight into typed arrays, not through a reused `number[]` whose emptying freed its storage each polygon; the default colour is filled by doubling copies; edges are deduplicated in place (`pairRuns`) and written from the runs, without a flat pair list in between. What is left is mostly writing and first touching the 216 MB of triangle buffers; runs of a step that land on a garbage collection or a busy machine can take twice as long, which is why the median is kept.

In the app the cook and the buffers run in a worker (ADR 0020): Grid 1000 × 1000 into Normal, cooked and buffered, about 0.66 s in Chromium, with the main thread blocked no longer than 5 ms meanwhile.

## To hold

- No step above 250 ms on a million points.
- With the cook in a worker (ADR 0020), nothing on the main thread above one frame (16 ms) except uploading buffers to WebGL.

The deploy on a push to `main` runs it after the tests (the repository's `.github/workflows/deploy.yml`, ADR 0026) and fails when a step takes more than three times the target, 750 ms: shared runners are slow and noisy, so the gate catches a step that got several times slower, not a few percent. This table stays the precise record.

Update the table when a change moves a number, with the date.

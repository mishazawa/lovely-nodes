# Speed benchmark

Stage 6 of the roadmap (#29): a million points cook and draw without freezing the page.

`npm run bench` runs `src/app/speed.bench.test.ts` in Node (skipped in `npm test`): a Grid of 1000 × 1000 points (998 001 quads) through Transform, an Attribute Wrangle (`@P.y += sin(@P.x) * cos(@P.z);`) and Normal, then the viewport's buffers (`meshBuffers`) and the edge list (`geometryEdges`). Each step is timed alone, median of 3 runs, in milliseconds.

## Numbers

Apple M1 Pro, Node 26. Times vary by machine; compare runs on one machine.

| Step | Baseline (2026-12-08) | Faster buffers (2026-12-08) |
|---|---:|---:|
| Grid | 25 | 28 |
| Transform | 8 | 8 |
| Attribute Wrangle | 62 | 65 |
| Normal | 1378 | 221 |
| viewport buffers | 1270 | 332 |
| edges | 467 | 73 |

Faster buffers: edges sorted by a counting sort instead of a Set of keys, quads split without the general ear clipping, polygon normals and vertex weights computed once per Normal, plain loops in place of `Math.hypot` and per-item lists. Viewport buffers stay above 250 ms: most of what is left is writing three floats per corner for positions, normals and colours; moving them off the main thread is the worker's part.

In the app the cook and the buffers run in a worker (ADR 0020): Grid 1000 × 1000 into Normal, cooked and buffered, about 0.66 s in Chromium, with the main thread blocked no longer than 5 ms meanwhile.

## To hold

- No step above 250 ms on a million points.
- With the cook in a worker (ADR 0020), nothing on the main thread above one frame (16 ms) except uploading buffers to WebGL.

Update the table when a change moves a number, with the date.

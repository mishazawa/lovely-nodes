# Speed benchmark

Stage 6 of the roadmap (#29): a million points cook and draw without freezing the page.

`npm run bench` runs `src/app/speed.bench.test.ts` in Node (skipped in `npm test`): a Grid of 1000 × 1000 points (998 001 quads) through Transform, an Attribute Wrangle (`@P.y += sin(@P.x) * cos(@P.z);`) and Normal, then the viewport's buffers (`meshBuffers`) and the edge list (`geometryEdges`). Each step is timed alone, median of 3 runs, in milliseconds.

## Numbers

Apple M1 Pro, Node 26. Times vary by machine; compare runs on one machine.

| Step | Baseline (2026-12-08) |
|---|---:|
| Grid | 25 |
| Transform | 8 |
| Attribute Wrangle | 62 |
| Normal | 1378 |
| viewport buffers | 1270 |
| edges | 467 |

## To hold

- No step above 250 ms on a million points.
- With the cook in a worker (ADR 0011), nothing on the main thread above one frame (16 ms) except uploading buffers to WebGL.

Update the table when a change moves a number, with the date.

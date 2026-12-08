# 0007. DOM and WebGL tests run in a real browser

Status: accepted 2026-12-08 (the developer asked for Playwright the same day).

## Context

The viewport's decisions are pure functions tested in Node: buffers from geometry, camera math, which gesture a press makes. What is left at the edge (a WebGL2 context, shaders, vertex state across draws, pointer capture, the draw loop) was to be checked by hand in `npm run dev`. Node has no WebGL, and a DOM imitation (jsdom, happy-dom) has none either. The first browser test of the renderer caught a real bug at once: after a mesh was replaced, an attribute of the shaded program stayed enabled on a deleted buffer and the next draw failed with `INVALID_OPERATION`; the fix was a vertex array per drawable.

lovely-nodes made the same choice for its editor (its ADR 0025).

## Decision

- **Browser tests are files named `*.dom.test.ts`** beside the module they test, run by Vitest's browser mode in Playwright's headless Chromium (`@vitest/browser-playwright`, `playwright`; dev dependencies). Input goes through `userEvent` from `vitest/browser` where it can.
- **One `npm test`.** `vitest.config.ts` has two projects: `node` (every other `*.test.ts`) and `dom`. `npx vitest run --project dom` runs the browser tests alone.
- **Skipped where Chromium is absent**: the config leaves the `dom` project out and prints why. Chromium is installed once per machine with `npx playwright install chromium`.
- **What goes there**: what only a browser can show: that the renderer draws without GL errors and puts something on screen, that pointer and wheel input reach the camera, focus and event order. Logic stays in pure functions with Node tests.
- `vitest.config.ts` imports `node:fs`, and we have no `@types/node`, so it is left out of `tsconfig.json`'s `include`, as lovely-nodes leaves its own out.

## Consequences

- A change to the viewport's edge or the app's DOM is checked by `npm test` on a developer's machine; `npm run dev` is left for how things look.
- Two dev dependencies and a Chromium download of a few hundred MB per machine.
- A machine without Chromium runs a green `npm test` that tested no DOM; the printed line is the only sign.

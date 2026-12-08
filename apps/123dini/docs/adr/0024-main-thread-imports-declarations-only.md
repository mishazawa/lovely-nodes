# 0024. The main thread imports declarations only

Status: accepted, 2026-12-08. Issue #110 (a smaller main chunk).

## Context

Since ADR 0020 the cook runs in a worker, but the main chunk still held every operation's run function and, through them, the whole snippet compiler: 626 kB minified, over Vite's 500 kB warning. The main thread needs only what an operation declares (node types for the editor, parms for help, selectors and group menus). It reached the run functions because the adapter built the node types and `operationOf` from `OPERATIONS`, and the help dialog listed `OPERATIONS`.

## Decision

- The operations layer exports `DECLARATIONS`, the declarations in the same order as `OPERATIONS` (a test checks they match). Declarations stay in the same file as their operation; the bundler keeps only what is reached.
- The adapter builds `geometryNodeTypes`, `nodeTypes` and the new `declarationOf(ref)` from `DECLARATIONS`. `operationOf` stays as it was for the cook; its map is built on first call, so nothing at module level reaches `OPERATIONS`.
- Main-thread app code reads declarations with `declarationOf` and `DECLARATIONS`; only code that runs in the cook worker (the cook, `cookSession.ts`, `cookDisplay.ts`, `saveToStash` in `pressButton.ts`) calls `operationOf` or uses `OPERATIONS`.

## Consequences

- Main chunk 626 kB → 400 kB (197 → 125 kB gzip), no build warning; the worker chunk is unchanged (363 kB).
- The rule is held by the bundle, not by a test: a main-thread call to `operationOf` or a use of `OPERATIONS` brings the operations back, and `npm run build` warns again.
- A new operation is added to both lists in `src/operations/index.ts`.

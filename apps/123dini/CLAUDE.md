# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

123dini is a browser application for procedural polygon modeling in the style of Houdini's SOPs. It is built on lovely-nodes (`@lovely-nodes/*`), which supplies the graph model, the network editor and the Parameter panel; this app adds the geometry engine, the geometry operations, the cook, the 3D viewport and the attribute spreadsheet. Scope is modeling only: no simulations, no volumes, no sculpting.

It lives in the lovely-nodes repository as the workspace `apps/123dini` ([ADR 0026](docs/adr/0026-in-the-lovely-nodes-repository.md); the repository side is the root's ADR 0043). The root [CLAUDE.md](../../CLAUDE.md) holds what is shared (branches, CI, dependencies, code style); this file and this app's docs rule inside `apps/123dini/`. Run every command below from the repository root.

**Before every task in this app, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and check the plan against it.** It is the single source of truth for the app's layers, the data model and dependency rules; a change that also touches `packages/` reads the root `docs/ARCHITECTURE.md` too. Vocabulary is in [CONTEXT.md](CONTEXT.md). Decisions are recorded in `docs/adr/NNNN-title.md` (context, decision, consequences).

## Commands

```bash
npm test                                   # Vitest, every test of the repository: Node, plus *.dom.test.ts in headless Chromium
npx vitest run apps/123dini                # only this app's tests
npx vitest run --project dom apps/123dini  # only its browser tests (ADR 0007); Chromium once per machine: npx playwright install chromium
npm run typecheck                          # the libraries, this app (apps/123dini/tsconfig.json) and its headless layers (tsconfig.headless.json)
npx vitest run apps/123dini/src/geometry/foo.test.ts   # one test file
npx vitest run -t "name of test"           # tests matching a name
npm run dev:123dini                        # Vite dev server (index.html → src/app/main.ts)
npm run build -w 123dini                   # Vite production build into apps/123dini/dist/
npm run bench:123dini                      # speed benchmark, a million points (docs/benchmark.md); fails above 3× the target; gates the deploy
```

Done means green: `npm test` and `npm run typecheck` both pass, run locally with Playwright's Chromium (and ffmpeg, for the libraries' integration tests) installed. There is no CI on pull requests; the deploy on `main` runs them again. Update this section when scripts change.

## Stack

- TypeScript `strict: true` with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters` (prefix an unused one with `_`), `noImplicitOverride` and `noFallthroughCasesInSwitch` (in place of a linter; the repository's `tsconfig.base.json`, shared with the libraries), ES modules, `NodeNext` resolution: relative imports use `.js` extensions. Vite for the app, Vitest for tests (`environment: "node"`; the root `vitest.config.ts`).
- One package, layers as folders under `src/` (geometry, snippet, operations, cook, adapter, viewport, app). Each layer's public API is its `index.ts`; another layer imports it only through that file. `src/layers.test.ts` enforces which layer may import which; `tsconfig.headless.json` type-checks geometry, snippet, operations, cook and adapter with lib `ES2022` only, so DOM or WebGL there fails `npm run typecheck`.
- **lovely-nodes is the one in this repository** (`packages/core`, `packages/editor`), read from its TypeScript sources through the `"source"` condition, at the libraries' lockstep version (`scripts/set-version.mjs` moves it). A library change is seen at once, with no release ([ADR 0026](docs/adr/0026-in-the-lovely-nodes-repository.md)).
- **lovely-nodes knows nothing about geometry** and must stay that way; the libraries never import from `apps/`. If something is missing there, stop and tell the developer what and why; once agreed, it is a library change of its own (in its package, with its tests and CHANGELOG line, following the root CLAUDE.md), which may land in the same pull request as the app change that needs it.
- We use lovely-nodes' public API only: `@lovely-nodes/core` and `@lovely-nodes/editor` (`mountEditor`, or `createEditorStore` + `mountNetworkView` + `mountParmPanel`, ADR 0019 there). Not `@lovely-nodes/editor/internals`: it has no stability promise.
- Dependencies allowed: `typescript`, `vite`, `vitest`, `@vitest/browser-playwright`, `playwright`, `@lovely-nodes/*`, `twgl.js`, `gl-matrix`. **Any other package, runtime or dev, needs developer approval first**: propose it with what it does, why hand-written code falls short, and its size, then wait for an answer. No three.js or other scene-graph library: camera, orbit and picking are our own code.
- Everything runs in the browser, in TypeScript. No backend, no C, no WebAssembly until a working prototype exists.

## Code style: moderate functional (as in lovely-nodes)

Goal: a human opens any file and edits it without learning a framework.
- Data is plain objects described by `type`s; variants are discriminated unions on `type`.
- Logic is pure functions. An operation takes geometries and parms and returns a new geometry; it never mutates its inputs. Columns it does not change are shared with the input, never copied and never written to.
- Side effects live at the edges: the cook cache, the editor subscription, WebGL, DOM.
- Modules and closures carry behaviour; a class only where a platform API requires one.
- One concept per file, named exports, small functions with descriptive names.
- Readable beats clever: a plain indexed loop over a typed array beats a chained one-liner, and is what hot paths want anyway.
- No `any`; `unknown` plus narrowing at boundaries.

## Tests

- Every function in the geometry, snippet and cook layers ships with headless tests in the same change; operations too. These run in Node with no DOM.
- Operations: check the result's counts, topology and attribute values on small inputs, and that the inputs are unchanged afterwards.
- Cook: count operation calls to prove the cache works (an unchanged node is not recomputed; a parm change recomputes that node and what is downstream of it, nothing else).
- Viewport and app code keeps its decisions in pure functions (buffers from geometry, camera math, picking rays) tested in Node; what only a browser shows (WebGL drawing, pointer input, focus) goes in `*.dom.test.ts`, run in headless Chromium (ADR 0007). How it looks is checked in `npm run dev:123dini`.

## How we work

- **Deploy**: a push to `main` publishes the build to Cloudflare Workers static assets (the repository's `.github/workflows/deploy.yml`, `apps/123dini/wrangler.jsonc`; https://123dini.mishazawa.workers.dev) beside the playground, gated by the type-check, the tests and the speed benchmark. `main` takes releases from `develop` as the root CLAUDE.md describes.
- `develop` is the working branch. The repository is `mishazawa/lovely-nodes`; this app's tickets are its issues labelled `app:123dini` (`gh issue list -l app:123dini`). `mishazawa/123dini` is archived: `#N` in this app's docs and history from before the move means `mishazawa/123dini#N`. Push and open pull requests when the developer asks.
- Tracer bullets: one thin slice end to end (box → transform → viewport and spreadsheet) before widening any layer.
- A change that shifts the architecture updates `docs/ARCHITECTURE.md` and adds an ADR in the same change. A change the user sees adds a line under `## Unreleased` in this app's [CHANGELOG.md](CHANGELOG.md) (a library change adds its own line in the root CHANGELOG).
- When a task seems to need breaking the documented architecture, stop and ask the developer, with options.
- Settle the open decisions listed in `docs/ARCHITECTURE.md` with the developer before building on them. Ask design questions one at a time: background, options A/B/C, a recommendation.
- Talk to the developer in Russian, in plain words, with Houdini terms as anglicisms (нода, сабнет, парм, провод). Code, docs and commit messages are in English.
- Houdini is the reference for behaviour and vocabulary; names, icons and visual identity are our own.

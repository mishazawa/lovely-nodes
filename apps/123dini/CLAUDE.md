# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

123dini is a browser application for procedural polygon modeling in the style of Houdini's SOPs. It is built on [lovely-nodes](https://www.npmjs.com/package/@lovely-nodes/core) (`@lovely-nodes/*`), which supplies the graph model, the network editor and the Parameter panel; this repo adds the geometry engine, the geometry operations, the cook, the 3D viewport and the attribute spreadsheet. Scope is modeling only: no simulations, no volumes, no sculpting.

**Before every task, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and check the plan against it.** It is the single source of truth for layers, the data model and dependency rules. Vocabulary is in [CONTEXT.md](CONTEXT.md). Decisions are recorded in `docs/adr/NNNN-title.md` (context, decision, consequences).

## Commands

```bash
npm test                          # Vitest, all tests: Node, plus *.dom.test.ts in headless Chromium
npx vitest run --project dom      # only the browser tests (ADR 0007); Chromium once per machine: npx playwright install chromium
npx tsc --noEmit                  # type-check the whole app
npm run typecheck                 # the above, plus the headless layers with no DOM/WebGL types (tsconfig.headless.json)
npx vitest run src/geometry/foo.test.ts   # one test file
npx vitest run -t "name of test"  # tests matching a name
npm run dev                       # Vite dev server (index.html → src/app/main.ts)
npm run build                     # Vite production build into dist/
npm run bench                     # speed benchmark, a million points (docs/benchmark.md); fails above 3× the target; its own CI job
```

Done means green: `npm test` and `npm run typecheck` both pass, locally and in CI (`.github/workflows/ci.yml`, on pushes and pull requests). Update this section when scripts change.

## Stack

- TypeScript `strict: true` with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters` (prefix an unused one with `_`), `noImplicitOverride` and `noFallthroughCasesInSwitch` (in place of a linter), ES modules, `NodeNext` resolution: relative imports use `.js` extensions. Vite for the app, Vitest for tests (`environment: "node"`).
- One package, layers as folders under `src/` (geometry, snippet, operations, cook, adapter, viewport, app). Each layer's public API is its `index.ts`; another layer imports it only through that file. `src/layers.test.ts` enforces which layer may import which; `tsconfig.headless.json` type-checks geometry, snippet, operations, cook and adapter with lib `ES2022` only, so DOM or WebGL there fails `npm run typecheck`.
- **lovely-nodes comes from npm** (`@lovely-nodes/core` and `@lovely-nodes/editor`, `^0.5.2`), used from their published `dist/`. A newer release is taken with `npm install @lovely-nodes/core@^<version> @lovely-nodes/editor@^<version>`; [ADR 0001](docs/adr/0001-foundations.md), "Depending on lovely-nodes", has the history.
- **Never change lovely-nodes from this repo.** It knows nothing about geometry and must stay that way. If something is missing there, stop and tell the developer what and why.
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
- Viewport and app code keeps its decisions in pure functions (buffers from geometry, camera math, picking rays) tested in Node; what only a browser shows (WebGL drawing, pointer input, focus) goes in `*.dom.test.ts`, run in headless Chromium (ADR 0007). How it looks is checked in `npm run dev`.

## How we work

- **Deploy**: a push to `main` publishes the build to Cloudflare Workers static assets (`.github/workflows/deploy.yml`, `wrangler.jsonc`; https://123dini.mishazawa.workers.dev), gated by the type-check and the tests, as lovely-nodes publishes its playground. It needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. `main` takes releases from `develop`.
- `develop` is the working branch. The repository is on GitHub (`mishazawa/123dini`, public). Tickets are GitHub issues there (`gh issue list`); push and open pull requests when the developer asks.
- Tracer bullets: one thin slice end to end (box → transform → viewport and spreadsheet) before widening any layer.
- A change that shifts the architecture updates `docs/ARCHITECTURE.md` and adds an ADR in the same change. A change the user sees adds a line under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md).
- When a task seems to need breaking the documented architecture, stop and ask the developer, with options.
- Settle the open decisions listed in `docs/ARCHITECTURE.md` with the developer before building on them. Ask design questions one at a time: background, options A/B/C, a recommendation.
- Talk to the developer in Russian, in plain words, with Houdini terms as anglicisms (нода, сабнет, парм, провод). Code, docs and commit messages are in English.
- Houdini is the reference for behaviour and vocabulary; names, icons and visual identity are our own.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A TypeScript library for building Houdini-style node-graph editors (web first). It models and edits graphs; it ships no evaluation engine.

The repository also holds applications built on the library, under `apps/` ([ADR 0043](docs/adr/0043-applications-in-apps.md)): `apps/123dini`, a procedural polygon modeller. **A task inside `apps/123dini` follows [apps/123dini/CLAUDE.md](apps/123dini/CLAUDE.md) and that app's own `docs/ARCHITECTURE.md` and ADRs**; this file still holds for branches, CI and dependencies. The libraries never import from `apps/`.

**Before every task, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and check the plan against it.** It is the single source of truth for layers, module responsibilities, data model, command/event catalog and dependency rules. For a task in `packages/editor`, also read the spec of the part it touches in [docs/editor/](docs/editor/) (listed under "editor" in `ARCHITECTURE.md`) and update it in the same change as the code; other parts' specs stay unread. Decisions are recorded in `docs/adr/NNNN-title.md` (context, decision, consequences).

## Commands

```bash
npm test                                   # Vitest, all workspaces (one root vitest.config.ts)
npm run typecheck                          # type-check everything from source: libraries + playground (npx tsc --noEmit), then apps/123dini and its headless layers
npx vitest run packages/core/src/foo.test.ts   # one test file
npx vitest run -t "name of test"           # tests matching a name
npx playwright install chromium            # once per machine: the browser the DOM tests (*.dom.test.ts) run in
npx vitest run --project dom               # only the DOM tests (headless Chromium); --project node for the rest
npm run dev -w playground                  # Vite playground (also: npm run dev)
npm run dev:123dini                        # the 123dini app
npm run bench:123dini                      # 123dini's speed benchmark, a million points; gates the deploy
npm run bench                              # timings on synthetic graphs of 500–5 000 nodes (packages/*/src/*.bench.ts); not part of npm test
npx vitest run -u packages/adapter-ffmpeg/src/node-reference.test.ts   # regenerate docs/nodes/ffmpeg.md after editing node types
npm run build                              # tsc-build the libraries into dist/, then Vite-build the playground and 123dini
node scripts/set-version.mjs 0.2.0 && npm install   # bump the lockstep version of the published packages (docs/releasing.md)
```

Node comes from nvm and is not on PATH in non-interactive shells; prefix `PATH=~/.nvm/versions/node/<version>/bin:$PATH` if `node` is missing.

Done means green: `npm test` and `npm run typecheck` both pass, run locally with ffmpeg and Playwright's Chromium installed so the integration tests and the DOM tests actually run (CI has neither and skips them; without Chromium `npm test` prints that the DOM tests were skipped). Update this section when scripts change.

## Stack

- TypeScript `strict: true` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`, `noFallthroughCasesInSwitch` (`tsconfig.base.json`, for every workspace), ES modules. npm workspaces: `packages/core`, `packages/editor`, `packages/adapter-ffmpeg`, `playground`, `apps/123dini`. An optional field of a public options type accepts `undefined` explicitly (`nodeIcon?: NodeIcon | undefined`), so hosts with `exactOptionalPropertyTypes` can pass what they may not have.
- `core` depends on no other workspace package and uses only standard JS (runs in browser and Node). DOM APIs belong in `editor`; Node APIs in adapters and tooling.
- Library packages compile with `tsc`. Vite builds `playground/`: one test page per scenario (graph editing, ffmpeg compile), checked by hand. The playground never runs ffmpeg; it shows the compiled command.
- Workspace packages export a `"source"` condition pointing at `src/index.ts`. The root `tsconfig.json`, `vitest.config.ts`, `playground/vite.config.ts`, `apps/123dini/tsconfig.json` and `apps/123dini/vite.config.ts` resolve it, so tests, type-check and the playground use sources with no build step; `dist/` is only for publishing. Each package's own `tsconfig.json` builds it with lib `ES2022` only (no DOM, no Node types), which keeps `core` honest; `editor` adds the DOM libs. Imports use `.js` extensions (`NodeNext`).
- Runtime dependencies of the libraries: none (123dini has `twgl.js` and `gl-matrix`). Dev dependencies: `typescript`, `vite`, `vitest`, and for the DOM tests `@vitest/browser-playwright` and `playwright` (ADR 0025). There is no `@types/node`: test-only Node code declares the slice it uses by hand (`packages/adapter-ffmpeg/src/test/node-child-process.d.ts`).
- **Any other package, runtime or dev, needs developer approval first**: propose it with what it does, why hand-written code falls short, and its size, then wait for an answer.

## Code style: moderate functional

Goal: a human opens any file and edits it without learning a framework.
- Data is plain objects described by `type`s. Commands and events are discriminated unions: `{ type: "node/create", ... }`.
- Logic is pure functions, e.g. `applyCommand(graph, command) → { graph, inverse, events }`. Updates return new objects with structural sharing; never mutate inputs.
- Side effects live at the edges: the store (current graph + event dispatch), DOM rendering, running ffmpeg in tests.
- Modules and closures carry behaviour; a class only where a platform API requires one.
- One concept per file, named exports, small functions with descriptive names.
- Readable beats clever: prefer a plain loop to a chained one-liner that takes effort to follow.
- No `any`; use `unknown` plus narrowing at boundaries (JSON loading, ffmpeg output).

## Tests

- Every function in `core` and the adapters ships with its tests in the same change. Core is developed test-first.
- `core` tests run headless, with no DOM.
- Editor: decisions are pure functions with headless tests. What only a browser can show (focus, the order of events, real typing and clicks, what a redraw does to the element in use) is tested in `*.dom.test.ts` files beside the DOM module, run in headless Chromium with `userEvent` from `vitest/browser` (ADR 0025). A change to a DOM module (`parm-panel.ts`, `network-view.ts`, the menus) ships with its DOM test; wait for the panel's deferred redraw with `expect.poll`. They are skipped where Chromium is not installed, so they run only locally.
- Commands: applying a command then its inverse returns the original graph.
- Serialization: save → load round-trips, and fixtures from older format versions still load.
- ffmpeg adapter: golden tests on the compiled command string, plus integration tests that run real ffmpeg on `lavfi` generators and compare frame md5 of two runs within the same test (e.g. compiled graph vs a hand-written equivalent command), never a stored md5, since hashes drift across ffmpeg versions. They are skipped when ffmpeg is absent, so they run only locally; whoever finishes a ticket runs them.

## Branches and CI/CD

- `develop` is the default branch on GitHub and the working branch; every change, a release's version bump included, is a branch merged into `develop` by a pull request; nothing is committed directly on `develop`. The flow is branch → PR into `develop` → release PR `develop` → `main` → PR `main` → `develop`. `main` is the release branch: merging `develop` into `main` publishes the playground and 123dini; a `v<version>` tag on `main` publishes the libraries to npm (ADR 0018, [docs/releasing.md](docs/releasing.md)).
- `main` is protected by the ruleset "main: releases only": changes land only through a pull request (no approvals required), merged with a merge commit (squash and rebase are refused); no force-push, no deletion, no bypass. Only `develop` → `main` release PRs go there; the ruleset cannot check the source branch, so that part is on us.
- A PR that changes what a user of the packages sees (API, behaviour, a fix, a new node) adds a line under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md) (a change to 123dini: in `apps/123dini/CHANGELOG.md`), written for that user; a breaking change says what to change in their code. Docs-only and internal changes add nothing. `scripts/set-version.mjs` moves those lines under the version at release.
- After each release, merge `main` back into `develop` with a PR and a merge commit (never squash), so the release merge commits are in `develop` and the branches don't show as diverged.
- Anyone with write access can push a `v*` tag, and a tag publishes to npm at once: push one only for a real release.
- GitHub Actions run **only on push to `main` and on `v*` tags**. PRs and other branches run nothing in CI, so local `npm test` and `tsc --noEmit` are the gate.

Deploy workflow, `.github/workflows/deploy.yml` (on push to `main`):
1. `npm ci`, then `npm run typecheck`, `npm test` and `npm run bench:123dini`. Any failure stops the workflow before deploy.
2. Build the playground and 123dini with Vite.
3. Deploy `playground/dist` and `apps/123dini/dist` to Cloudflare Workers static assets via `cloudflare/wrangler-action`, each by its own `wrangler.jsonc` (`playground/`, `apps/123dini/`; https://123dini.mishazawa.workers.dev); wrangler stays out of `package.json`.
- Secrets: `CLOUDFLARE_API_TOKEN` (Workers edit permission only), `CLOUDFLARE_ACCOUNT_ID`.

Release workflow, `.github/workflows/release.yml` (on push of a `v*` tag): checks the tag equals every package version and `CHANGELOG.md` has a section for it, `npm ci`, `npm run typecheck`, `npm test`, then `npm publish --workspaces`. Auth is npm trusted publishing (`id-token: write`, no npm token secret), which adds provenance. No caching; `concurrency` per tag without cancelling.
- No caching: no `actions/cache`, no `cache:` option on `actions/setup-node`.
- `concurrency` group per branch with `cancel-in-progress: true`, so only the newest push deploys.
- `permissions: contents: read`.

Rules for every workflow file:
- Every `actions/upload-artifact` step sets `retention-days: 1`.
- Pass files between steps inside one job; upload an artifact only when another job or a human needs it.

## How we work

- Tracer bullets: get one thin end-to-end slice working (graph → compile → ffmpeg run in local integration tests, command visible in the playground) before widening any layer.
- A change that shifts the architecture updates `ARCHITECTURE.md` and adds an ADR in the same change.
- When a task seems to require breaking the documented architecture, stop and ask the developer, with options.
- Settle the open decisions listed in `ARCHITECTURE.md` with the developer before building on them.
- Houdini is the UX reference; names, icons and visual identity are our own.

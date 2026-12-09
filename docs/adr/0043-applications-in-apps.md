# 0043: Applications live in this repository under apps/

Status: accepted 2026-12-09.

## Context

123dini, a procedural polygon modeller in the browser, is the main application built on lovely-nodes. It lived in its own repository (`mishazawa/123dini`) and took the libraries from npm (`^0.5.2` when it moved). Every library change it needed meant a release first, and the app trailed the libraries by one or more versions. Its issues and its docs lived apart from the library they drove.

## Decision

Applications built on the libraries live in this repository under `apps/<name>`, as private npm workspaces. 123dini is the first: `apps/123dini`, with its whole git history (paths rewritten under `apps/123dini/`, then merged with unrelated histories).

- **The app runs on the libraries as they are in the repository.** It depends on `@lovely-nodes/core` and `@lovely-nodes/editor` at the lockstep version (`scripts/set-version.mjs` keeps the range in step, `scripts/check-release-version.mjs` checks it), and resolves them through the `"source"` condition, as the playground does: Vite (`apps/123dini/vite.config.ts`), Vitest (the root config) and `tsc` (`customConditions` in `apps/123dini/tsconfig.json`). No release is needed for the app to see a library change.
- **The dependency points one way.** `packages/*` and `playground` never import from `apps/`, and know nothing about an app's domain (no geometry in lovely-nodes). The app uses the libraries' public entry points only, never `@lovely-nodes/editor/internals`. A library change an app needs is a library change in its own right: its own ADR where it shifts the library's architecture, its CHANGELOG line, its tests in the package.
- **The app keeps its own architecture.** `apps/123dini/docs/ARCHITECTURE.md`, its ADRs (`apps/123dini/docs/adr/`, numbered on their own), `CONTEXT.md`, `CHANGELOG.md` and `CLAUDE.md` stay in the app's folder and rule inside it. This file and the root ADRs rule the libraries and the repository as a whole.
- **One TypeScript strictness for the repository.** The app's extra compiler flags (`exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) move into `tsconfig.base.json`, so the libraries are held to them too; since the app type-checks the libraries' sources, they had to pass them anyway. Optional fields of the public option types accept `undefined` explicitly (`nodeIcon?: NodeIcon | undefined`), so a host with `exactOptionalPropertyTypes` can pass an option it may not have.
- **One test run, one type-check.** The root `vitest.config.ts` runs the app's tests in its `node` and `dom` projects. `npm run typecheck` runs the root program (libraries and playground), the app's program, and the app's headless program (`apps/123dini/tsconfig.headless.json`: its geometry, snippet, operations, cook and adapter layers with lib `ES2022` only).
- **Deploy.** A push to `main` deploys the playground and 123dini, each to its own Cloudflare Worker (`playground/wrangler.jsonc`, `apps/123dini/wrangler.jsonc`, https://123dini.mishazawa.workers.dev), with the same account secrets, gated by `npm run typecheck`, `npm test` and the app's speed benchmark (`npm run bench:123dini`). The app's own CI on pull requests is dropped: as for the libraries, the local run is the gate.
- **Issues** move here with `gh issue transfer`, labelled `app:123dini`. Pull requests cannot move; `mishazawa/123dini` is archived read-only and keeps them. `#N` in the app's docs and history from before the move means `mishazawa/123dini#N`.

## Consequences

- A change that touches a library and the app lands in one pull request, tested together.
- A breaking library change breaks the app's type-check or tests in the same change, so it is fixed there, not discovered at the next upgrade.
- The app is private and never published; `npm publish --workspaces` skips it.
- `npm test` now also runs the app's ~180 test files; the libraries' own runs can be narrowed with `npx vitest run packages/`.

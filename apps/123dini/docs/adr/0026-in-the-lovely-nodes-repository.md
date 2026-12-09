# 0026: 123dini lives in the lovely-nodes repository

Status: accepted 2026-12-09. Replaces "Depending on lovely-nodes" in [ADR 0001](0001-foundations.md).

## Context

123dini took `@lovely-nodes/core` and `@lovely-nodes/editor` from npm (`^0.5.2` at the end), from their built `dist/`. A change it needed in lovely-nodes waited for a release, and the app's issues lived apart from the library's. Linking a sibling checkout had been tried and dropped (ADR 0001): the path dangled in every git worktree.

## Decision

123dini moves into the lovely-nodes repository as the workspace `apps/123dini`, with its whole history; the repository-wide side is lovely-nodes [ADR 0043](../../../../docs/adr/0043-applications-in-apps.md).

- lovely-nodes is the version in the same repository, read from its TypeScript sources through the `"source"` condition (`apps/123dini/vite.config.ts`, the root `vitest.config.ts`, `customConditions` in `tsconfig.json`). The declared range follows the libraries' lockstep version. Moving took 123dini from 0.5.2 to 0.6.0 with no change to its code.
- lovely-nodes still knows nothing about geometry, and 123dini still uses only its public entry points. Something missing there is a lovely-nodes change of its own, in its package, with its tests, CHANGELOG line and (when it shifts the library) its ADR; it may land in the same pull request as the app change that needs it.
- This app's architecture, ADRs, vocabulary and changelog stay here, in `apps/123dini/`.
- Tests, type-check, the benchmark and deploy run from the repository root: `npm test`, `npm run typecheck`, `npm run bench:123dini`, `npm run dev:123dini`. A push to `main` deploys the app to https://123dini.mishazawa.workers.dev beside the playground, gated by all of them. There is no CI on pull requests.
- Issues are in `mishazawa/lovely-nodes` with the label `app:123dini`. `mishazawa/123dini` is archived; `#N` in these docs and in history from before the move means `mishazawa/123dini#N`.

## Consequences

- The app sees a library change at once, and a breaking one fails its type-check or tests in the same change.
- The speed benchmark is no longer a CI job on every push; it gates the deploy and is run locally.

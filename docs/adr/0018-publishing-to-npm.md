# 0018: Publishing the libraries to npm

## Context
`core`, `editor` and `adapter-ffmpeg` were private workspaces at `0.0.0`, built into `dist/` but never published. Apps outside this repository should be able to install them. The scope, the license, how versions move and how a release is triggered were open.

## Decision
- The three library packages are published under the `@lovely-nodes` npm scope (an npm organization), MIT licensed, public. `playground` stays private.
- One version for all three, in lockstep; workspace dependencies on each other are pinned to that exact version. `scripts/set-version.mjs <version>` sets it everywhere (`npm version --workspaces` leaves the dependency ranges behind), then `npm install` updates the lockfile. Versions start at `0.1.0`; while at `0.x` a minor bump may break the API.
- A package ships `dist/` (JavaScript, declarations, source and declaration maps) and `src/` without tests, so the `"source"` export condition and the maps point at files that exist. `prepack` cleans and rebuilds `dist/`, so nothing stale is published. `sideEffects: false`: importing a module changes nothing until a function is called (styles are installed by `mountNetworkView` / `mountParmPanel`).
- A release is a `v<version>` tag on `main`. `.github/workflows/release.yml` runs on that tag: checks the tag equals every package version, type-checks, tests, and runs `npm publish --workspaces`. It authenticates with npm trusted publishing (OIDC, `id-token: write`), so no npm token is stored, and npm attaches provenance.
- Trusted publishing is configured per existing package, so `0.1.0` is published by hand from a developer machine; each package is then linked to the workflow on npmjs.com.

## Consequences
- GitHub Actions now also run on `v*` tags, not only on pushes to `main` (ADR 0002 otherwise stands).
- A published version is permanent: a broken release is fixed by publishing the next patch, not by unpublishing.
- The public API is what each `src/index.ts` exports; removing or changing an export needs a minor bump while at `0.x`.

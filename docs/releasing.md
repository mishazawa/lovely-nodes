# Releasing to npm

`@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` are released together with one version ([ADR 0018](adr/0018-publishing-to-npm.md)).

## Which version

- **Major**: changes that break compatibility.
- **Minor**: big features; they may break compatibility.
- **Patch**: small changes that stay compatible (a fix, a small feature that only adds API).

Pick the number from what is under `## Unreleased` in the changelog before running the script.

## A release

Every change reaches `main` the same way: a branch → a pull request into `develop` → a release pull request `develop` → `main` → a pull request `main` → `develop`. Nothing is committed directly on `develop` or `main`, and every merge is a merge commit (never squash or rebase). A release without a new npm version (say, only to deploy the playground and 123dini) is steps 3 and 5.

1. On a branch from `develop` (e.g. `release-0.2.0`), set the version and update the lockfile:
   ```bash
   node scripts/set-version.mjs 0.2.0
   ```
   ```bash
   npm install
   ```
   The script also moves the lines under `## Unreleased` in [`CHANGELOG.md`](../CHANGELOG.md) under `## 0.2.0 — <today>` and leaves Unreleased empty. Read the new section before you go on.
2. Run `npm test` and `npm run typecheck` locally with ffmpeg and Playwright's Chromium installed, and `node scripts/check-release-version.mjs 0.2.0`. Commit (`Release 0.2.0`), then merge the branch into `develop` through a pull request.
3. Merge `develop` into `main` through a pull request with a merge commit (`main` accepts nothing else). The push to `main` deploys the playground and 123dini.
4. Tag that merge commit on `main` and push the tag:
   ```bash
   git tag v0.2.0 && git push origin v0.2.0
   ```
   The `Release to npm` workflow checks that the tag matches the package versions and that the changelog has a section for it, runs the checks and publishes all three packages with provenance. The registry can take a few minutes to show the new version as `latest`.
5. Merge `main` back into `develop` with a pull request and a merge commit, so the branches don't diverge.

To see what a package will contain: `npm pack --dry-run -w packages/core`.

## First release and trusted publishing (one time)

Trusted publishing can only be set up for a package that already exists, so `0.1.0` goes out by hand:

1. Create the free `lovely-nodes` organization on npmjs.com and run `npm login`.
2. From a clean `main` at `0.1.0`: `npm publish --workspaces` (prepack builds each package; the playground is private and skipped).
3. On npmjs.com, for each of the three packages: Settings → Trusted publisher → GitHub Actions, repository `mishazawa/lovely-nodes`, workflow `release.yml`. Then set "Require two-factor authentication and disallow tokens", so only the workflow can publish.

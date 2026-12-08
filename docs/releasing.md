# Releasing to npm

`@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` are released together with one version ([ADR 0018](adr/0018-publishing-to-npm.md)).

## Which version

- **Major**: changes that break compatibility.
- **Minor**: big features; they may break compatibility.
- **Patch**: small changes that stay compatible (a fix, a small feature that only adds API).

Pick the number from what is under `## Unreleased` in the changelog before running the script.

## A release

1. On `develop`, set the version and update the lockfile:
   ```bash
   node scripts/set-version.mjs 0.2.0
   ```
   ```bash
   npm install
   ```
   The script also moves the lines under `## Unreleased` in [`CHANGELOG.md`](../CHANGELOG.md) under `## 0.2.0 — <today>` and leaves Unreleased empty. Read the new section before you go on.
2. Run `npm test` and `npx tsc --noEmit` locally with ffmpeg installed, then merge `develop` into `main` through a pull request with a merge commit (`main` accepts nothing else).
3. Tag the merge on `main` and push the tag:
   ```bash
   git tag v0.2.0 && git push origin v0.2.0
   ```
   The `Release to npm` workflow checks that the tag matches the package versions and that the changelog has a section for it, runs the checks and publishes all three packages with provenance.
4. Merge `main` back into `develop` with a pull request and a merge commit, so the branches don't diverge.

To see what a package will contain: `npm pack --dry-run -w packages/core`.

## First release and trusted publishing (one time)

Trusted publishing can only be set up for a package that already exists, so `0.1.0` goes out by hand:

1. Create the free `lovely-nodes` organization on npmjs.com and run `npm login`.
2. From a clean `main` at `0.1.0`: `npm publish --workspaces` (prepack builds each package; the playground is private and skipped).
3. On npmjs.com, for each of the three packages: Settings → Trusted publisher → GitHub Actions, repository `mishazawa/lovely-nodes`, workflow `release.yml`. Then set "Require two-factor authentication and disallow tokens", so only the workflow can publish.

# 0002: Branches and deploy

## Context
The playground is the place features are checked by hand, so it should be published. CI minutes and complexity should stay low.

## Decision
- `develop` is the default working branch; feature branches merge into it. `main` is the release branch.
- GitHub Actions run only on push to `main`: type-check, test, build the playground with Vite, deploy `playground/dist` to Cloudflare Workers static assets with `cloudflare/wrangler-action`.
- `wrangler.jsonc` lives in `playground/`; wrangler is not a `package.json` dependency.
- No CI caching; one deploy per branch at a time (newest push cancels older runs); `contents: read` permissions; uploaded artifacts kept 1 day.

## Consequences
- PRs and pushes to other branches get no CI; local `npm test` and `tsc --noEmit` must pass before merging.
- A failing check on `main` blocks the deploy but not the merge itself.
- The Cloudflare token needs only Workers edit permission.

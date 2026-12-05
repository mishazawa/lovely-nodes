# 0001: Stack and package layout

## Context
The library has three layers (core, editor, adapters) with a strict rule that core depends on nothing else. Package layout and monorepo tooling was an open decision.

## Decision
- TypeScript, `strict: true`, ES modules.
- npm workspaces: `packages/core`, `packages/editor`, `packages/adapter-ffmpeg`, `playground`.
- Library packages compile with `tsc`; Vite builds `playground/` (one hand-checked test page per scenario); Vitest runs tests.
- No runtime dependencies. Dev dependencies: `typescript`, `vite`, `vitest`. Any other package needs developer approval.

## Consequences
- Layering is enforced by package dependencies: `core` lists no workspace package.
- `core` uses only standard JS so it runs in browser and Node; DOM code lives in `editor`, Node code in adapters and tooling.
- No extra monorepo tool (Turborepo, Nx, pnpm); build order follows workspace dependencies.

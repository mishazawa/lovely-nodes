# 0025: DOM tests run in a real browser

Status: accepted 2026-12-08 (the dependency approved by the developer the same day).

## Context

The editor's decisions live in pure functions tested headless in Node ([ADR 0007](0007-svg-network-view-behind-a-scene.md), [ADR 0019](0019-editor-state-and-editor-store.md)); its DOM modules (`parm-panel.ts`, `network-view.ts`, the menus) were checked by hand in the playground. Two bugs in the Parameter panel got through that way and were fixed in #238 and #239: after editing a field, a click on a button was lost and the focus fell to `<body>`, and a menu closed as it opened. Both come from the order in which a browser commits a field (`change` before `blur`), moves the focus on a press and delivers the click, against a panel that replaces its elements on a redraw.

A DOM imitation in Node (jsdom, happy-dom) does not do those things: a click there moves no focus and commits no field, so a test would dispatch the events in the order its author assumes, and would have passed on the broken panel.

## Decision

- **DOM tests are files named `*.dom.test.ts`** beside the module they test, run by Vitest's browser mode in Playwright's headless Chromium (`@vitest/browser-playwright`, `playwright`; dev dependencies). Input goes through `userEvent` from `vitest/browser`, which drives the browser's real pointer and keyboard.
- **One `npm test`.** `vitest.config.ts` has two projects: `node` (every other `*.test.ts`, as before) and `dom`. `npx vitest run --project dom` runs the browser tests alone.
- **Skipped where Chromium is absent**, as the ffmpeg integration tests are without ffmpeg ([ADR 0006](0006-ffmpeg-runs-only-in-local-tests.md)): the config leaves the `dom` project out and prints why. Chromium is installed once per machine with `npx playwright install chromium`. CI installs none, so the DOM tests run only locally; whoever finishes a change in a DOM module runs them.
- **What goes there**: what only a browser can show: focus, the order of events, real typing and clicks, what a redraw does to the element in use. Logic stays in pure functions with headless tests; a DOM test is not a second place to test it.
- Tests wait for the panel's deferred redraw with `expect.poll`, never by reading the DOM right after a dispatch.

## Consequences

- A change to a DOM module is checked by `npm test` on a developer's machine, and the playground is left for how things look.
- Two dev dependencies (about 5 MB of packages) and a Chromium download of a few hundred MB per machine.
- Not covered: the native list of a `<select>`, which no page script or screenshot sees; the tests check that the menu's element survives and that a pick lands.
- A machine without Chromium runs a green `npm test` that tested no DOM; the printed line is the only sign.

# 0006: ffmpeg runs only in local integration tests

## Context
The playground deploys as static files on Cloudflare, where no process can run. ffmpeg.wasm would work there, but its core is ~31 MiB (over the 25 MiB asset limit), GPL, FFmpeg 5.1.4 (local is 9.1) and 12–25× slower. A local dev-server endpoint would run ffmpeg from HTTP requests. The playground's purpose is to try nodes in a UI, not to render video. Stored frame md5s drift across ffmpeg versions.

## Decision
- The playground never runs ffmpeg; it shows the graph JSON and the compiled command.
- ffmpeg runs only in the adapter's integration tests, through Node `child_process`, on `lavfi` generators.
- Integration tests compare two runs within the same test, never a stored md5. CI does not install ffmpeg, so they are skipped there; they run locally, and finishing a ticket requires running them.
- No ffmpeg.wasm, no dependencies added.

## Consequences
- Compile stays pure and browser-safe; the Node runner is test-only code.
- Nothing in CI proves a real ffmpeg run; correctness depends on local runs.
- A rendered preview (the MVP's display-flag frame) needs a new decision: wasm, a local server, or a hosted one.

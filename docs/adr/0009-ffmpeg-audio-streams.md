# 0009: Audio streams in the ffmpeg adapter

## Context
Stage 1 was video only: `ffmpeg::input` had one video output, `ffmpeg::output` one required video input, and the compiled command had exactly one `-map`. Stage 2 adds audio, which ffmpeg carries as separate streams that never mix with video (ADR 0004). A file usually holds both, and an output file usually wants both. Saved graphs from stage 1 must keep loading and compiling unchanged, and node type versions are never upgraded on load (ADR 0005).

## Decision
- A graph may contain several `ffmpeg::output` nodes; a compile still targets one (the display node by default).
- `ffmpeg::output` takes two fixed inputs: 0 video, 1 audio. Neither alone is required (`minInputs: 0`), but at least one must be wired, else the compile reports `nothing-to-compile`. Each wired input gets its own `-map`, in input order. This replaces "exactly one `-map`".
- `ffmpeg::input` has two outputs: 0 video (`[N:v]`), 1 audio (`[N:a]`). One `-i` per input node, whichever outputs are used.
- Both types stay `v1`: the change is additive, and stage 1 graphs only use port 0 on each.
- A display flag on an audio node compiles that audio only, to the sink. A bypassed output target sends every wired input to the sink (it still maps each).
- Fan-out of an audio output inserts `asplit=N`, as video inserts `split=N`.
- New node types: `ffmpeg::sine::v1` (0 → 1 audio, the audio test source, a `sine` filter inside the graph) and `ffmpeg::volume::v1` (1 audio → 1 audio).

## Consequences
- An unwired `ffmpeg::output` is no longer an `empty-input` problem from `validate`; the editor does not mark it red, and the compile reports `nothing-to-compile` instead.
- Several result streams need the emission order to start from several nodes; the adapter's internal helpers take a list of result sources.
- Integration tests hash audio and muxed audio + video with `-f md5`, comparing to hand-written commands in the same test (ADR 0006).
- Nodes that combine several audio streams (`amix`, `concat`) wait for variadic inputs in core.

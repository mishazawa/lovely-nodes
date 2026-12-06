# 0004: Hybrid port typing

## Context
ffmpeg has two stream kinds that never mix (video, audio); build123d has overlapping geometry kinds where many operations accept several. Houdini's SOPs let any port connect and report wrong input as a node error at cook time; its VOPs type ports and refuse or convert. Fast wiring gestures (drop a node onto a wire, shake to disconnect) should never fail because of types.

## Decision
Ports declare types (outputs one type, inputs an accepted set, `*` for any), but types never block an edit. `connect` and loading always succeed; a pure `validate(graph)` reports mismatches as problems on nodes, and a compile fails only on problems upstream of its target.

## Consequences
- Commands have no "rejected for type" path, and agent-written JSON with bad wiring still loads.
- A graph can be saved in an invalid state; every consumer (editor, playground, adapters) must surface `validate` problems.
- Switching to strict typing later would break saved graphs that contain mismatches.
- A bypassed node is a pass-through for these checks: [ADR 0016](0016-bypass-is-a-pass-through.md).

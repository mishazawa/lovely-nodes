# 0031: Template and lock flags

Status: accepted 2026-12-08.

## Context

`ARCHITECTURE.md` has listed the node flags as "bypass, display, template, lock" from the start, but only display and bypass were built. In Houdini the template flag shows a node's result in the viewer as a reference beside the displayed one, on any number of nodes, and the lock flag freezes a node's output so it no longer cooks. lovely-nodes ships no evaluation engine: what a node's result is, and whether it is cached, belongs to the host (an adapter).

## Decision

Settled with the developer:

- **Both flags are added, as marks only.** `Flags` gains `template?: true` and `lock?: true`. Core stores them, saves and loads them, and undoes them through `flag/set` and `flag:changed`, like bypass: any number of nodes may carry each, and setting one changes nothing else. They have no meaning in core: `validate`, compile and the display rules ignore them. The host gives them their meaning (a viewer drawing templated nodes as a reference; a host keeping a locked node's last result). The ffmpeg adapter ignores both.
- **Lock does not forbid edits**, as in Houdini: parms and wires of a locked node can still be changed. A host that freezes a locked node's output decides what such an edit means.
- **Dots take neither**, as they take no flag (`flag-on-dot`).
- **Core lists the flags** in `FLAG_NAMES` (`display`, `bypass`, `template`, `lock`, the key order of saved files) with `isFlagName`; loading still refuses a flag outside it. Flags declared by an adapter are a separate question, not settled here.
- **Editor**: a box has two strips on each side, as in Houdini: bypass then lock on the left edge, template then display on the right edge (`FLAG_SIDE_WIDTH` per side; a multi-input bar spans between them). The strips, the node context menu (Display, Bypass, Template, Lock) and the Parameter panel's flag buttons toggle them. Keys: Q bypass, W template, R display, and a `lock` keymap action with no default key. Bypass, template and lock toggle on every selected node through one intent, `selection/toggle-flag { flag }`; display goes to one node through `selection/display`. Colours: `--ln-template`, `--ln-lock` in the network view, `--ln-panel-template`, `--ln-panel-lock` in the panel.

## Consequences

- The JSON format stays v1: a file without the new flags reads as before. A file with them does not load in an older version (its loader refuses an unknown flag).
- Code that lists flags reads `FLAG_NAMES` instead of naming display and bypass.
- The node box's inner area is narrower by two strips; ports keep their places along the edge, the multi-input bar sits between the inner strips.

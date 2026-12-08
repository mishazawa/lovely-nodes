# 0024: The host supplies its own problems to the editor store

Status: accepted 2026-12-08; built in [#235](https://github.com/mishazawa/lovely-nodes/issues/235).

## Context

The editor marks a node and lists what is wrong with it from `validate(graph, types)` alone, which the editor store runs once per graph ([ADR 0022](0022-scene-built-from-the-previous-one.md)). An adapter that cooks or compiles finds problems `validate` cannot know: a snippet that does not compile, a cook error, a missing input file, the ffmpeg compile's `stream-mismatch`. They belong on the node like any other problem (Houdini's red or yellow badge and the error text in the parameter pane), but the host had no public way to put them there, and nothing in `editor` may know an adapter.

Three shapes were possible: a method replacing the whole list, an option holding a getter the editor calls, or new commands in core.

## Decision

- **`editorStore.setProblems(problems)`** replaces the host's problems as a whole; an empty list clears them. The host calls it each time its cook or compile finishes. A getter would leave the editor not knowing when to redraw; commands would put them in the graph.
- **One problem kind, `AdapterProblem`**, defined by the editor: `{ type: "adapter", path, severity: "error" | "warning", message, parm? }`. `message` is written by the adapter and shown as it is (`describeProblem` returns it); `parm` ties it to one parm. The editor learns nothing about the adapter. Core's `Problem` union and `validate` are unchanged; `EditorProblem = Problem | AdapterProblem` is what the editor shows.
- **Shown together with `validate`'s.** `editorStore.getProblems()` is `validate`'s problems of the current graph, then the host's, and is what the scene and the Parameter panel read. `validate` still runs once per graph; another host list only joins the two again.
- **They are the host's, not editor state.** Held beside the state: not in `EditorState`, not in the scene file, not in the history. The editor never changes them: they are kept through every graph change, a rename and a loaded scene included, until the next `setProblems`. A problem whose `path` names no node is shown nowhere. Following renames would be a guess at what the next cook will say; the host cooks again after a change and replaces the list.
- **One event, `problems:changed`**, in a notification of its own with the state unchanged. A list equal to the one held (field by field) notifies nothing, so a host may call `setProblems` after every cook, from inside a listener too, without a loop. It is not an intent and is allowed while a gesture runs.
- **Severity.** Every problem of `validate` is an error. A node with an error is edged and marked red (`--ln-problem`) as before; one whose problems are all warnings yellow (`--ln-warning`). Ports and wires are marked only by `validate`'s problems, which name them.

## Consequences

- An evaluating adapter (build123d later) reports cook errors with no change to core or to the editor.
- The playground puts the ffmpeg compile's own problems and warnings on their nodes (`adapterProblemsOf`).
- A stale problem stays on its node until the host supplies a new list; a host that recomputes on release shows the old ones during a drag.
- Code that switches over the problems of a scene node or of `parmPanelModel` exhaustively has the `adapter` case to add; code that reads only `validate`'s result has nothing to change.

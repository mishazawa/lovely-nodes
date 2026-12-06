# 0013: History lives in the editor

## Context
The core store kept the undo and redo stacks of graph transactions. Node positions are editor data outside core (ADR 0003), so moving nodes could never be undone, and ADR 0003 left "core's undo does not cover node moves; the editor must solve both" open. With multi-select, the developer wants one history: moving ten nodes, deleting three and renaming one are three Ctrl+Z steps, undone in that order. Two independent stacks (core for the graph, editor for layout) cannot keep that order, and an opaque "external entry" slot in core would make core hold history it does not understand. Settled in the map ticket "Multi-select model" (#63).

## Decision
- **Core inverts, it does not remember.** `applyCommand` / `applyTransaction` keep returning `{ graph, inverse, events }`; computing inverses stays in core because only core knows what a command means (subtree deletes, renames rewriting paths).
- **The core store holds only the current graph**: `getGraph`, `dispatch(commands)` returning the transaction result (inverse included), `subscribe`, `replace`. Its undo and redo stacks, `undo`, `redo`, `canUndo`, `canRedo` go away.
- **The editor owns the one history.** An entry holds a graph part (the inverse to dispatch) and/or a layout part (positions before and after). Undo dispatches the graph inverse and restores layout as one step; the inverse returned by that dispatch is what redo dispatches, so renames made in between stay correct. A new entry clears redo. Moving nodes is an entry; deleting nodes is one entry carrying their positions.
- Merging rapid edits into one entry (map ticket "Merge rapid edits into one undo entry") is therefore an editor concern.

## Consequences
- Headless users (agents, scripts, tests) get no undo from core; they keep the inverses `dispatch` returns if they need one.
- The playground's Undo/Redo buttons and Cmd+Z go through the editor history; core's store tests for undo/redo move to the editor.
- ADR 0003's consequence "core's undo does not cover node moves" is resolved: there is no core undo.

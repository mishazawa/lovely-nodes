# 0020: A wire index derived from the wire list and cached by its identity

Status: accepted 2026-12-07; built in [#194](https://github.com/mishazawa/lovely-nodes/issues/194).

## Context

A graph's wires are one flat array sorted by the `to` end ([ADR 0003](0003-nodes-addressed-by-path.md), [ADR 0005](0005-json-format-v1.md)). Finding the wire into an input, or the wires out of a node, was a scan of the whole array. `validate` does that for every input of every node, and the loop check of `wire/connect` (`reaches`) for every node it visits, so both grew with nodes × wires: measured in [#150](https://github.com/mishazawa/lovely-nodes/issues/150), `validate` took 60 ms at 2 000 nodes and 400 ms at 5 000, and it runs on every store batch in the network view.

Graphs are plain immutable data: every command returns a new graph, and a command that does not touch the wires returns the same wire array (structural sharing).

## Decision

- **The graph model and the JSON format stay as they are.** `Graph.wires` is still the sorted array; no index is stored in a graph or a file.
- **`wireIndex(wires)` (`packages/core/src/wire-index.ts`) derives the lookups from a wire array**: the wires into each node by input index, and the wires out of each node, both in the array's order. It is built on first use and kept in a module-level `WeakMap` keyed by the array itself, so it lives exactly as long as that array.
- **`wires.ts` is the only reader.** `wireInto`, `wiresInto`, `wiresFrom` and `reaches` go through the index; the rest of core calls those and never the index directly.
- **A wire array is never changed in place once it is part of a graph.** The cache rests on this. A function that builds a new array may `push` to it and `sort` it while the array is still local; once it is returned inside a graph, or passed to anything in `wires.ts`, it is frozen by convention. Nothing enforces the rule at run time.

## Consequences

- `validate` and `wire/connect` grow linearly with the graph: about 2 ms and 0.1 ms at 2 000 nodes.
- A command that changes the wires returns a new array, and the next lookup on it builds the index again: one linear pass (about 1.5 ms for `wire/connect` at 5 000 nodes with the build, 0.25 ms without). Commands that do not touch the wires (`parm/set`, `flag/set`) keep the array and the index. `npm run bench` times both: its "fresh wire list" cases build the index inside the timing.
- Core now holds module-level state. It is a memo of a pure function of its key, so results do not depend on it, and the `WeakMap` drops an index with its array (old graphs in an undo history keep theirs only while they are referenced).
- **Changing a wire array in place after a lookup gives stale answers with no error.** A review of a change that adds `push`, `sort` or `splice` on wires checks that the array is still local.
- Other lookups that scan a whole table per item (the editor's `scene()`, [#195](https://github.com/mishazawa/lovely-nodes/issues/195)) can read the same index through `wires.ts`, or derive their own the same way.
- `wiresTouching` and `withoutWireInto` still filter the whole array: one linear pass per call, and they return a new array anyway.

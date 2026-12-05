# 0005: JSON format v1

## Context
The saved JSON is the contract between programs: agents and other apps read and write it directly, sometimes by hand and sometimes without the adapter that defines the node types. The in-memory graph is a flat table keyed by path (ADR 0003).

## Decision
- The file mirrors memory: flat `nodes` keyed by path, flat `wires`, a `format` marker and an integer `version`, migrated on load by a chain of pure functions.
- Loading rejects only broken structure. Unknown node types, out-of-range ports, type mismatches and undeclared params load and are reported by `validate`; an unknown-type node is kept verbatim.
- Missing params are filled from defaults on load; a node keeps the type version it was saved with.
- Save is deterministic.

## Consequences
- A graph opened without its adapter, or written by an agent with mistakes, still loads and round-trips without losing data.
- Every consumer must tolerate nodes whose type is unknown; compiling through one fails.
- Changing the file shape later costs a migration function plus a kept fixture per version.

# 0017. Inputs an operation uses

Status: accepted, 2026-12-08. Roadmap 5 (#28): Switch.

## Context

The cook cooked every wired input of a node before running it. Houdini's Switch cooks only the input it passes on: the others may be expensive, or broken, and their problems should not show. Later nodes (a For-Each's feedback, an If-like switch on a detail value) will want the same.

## Decision

- An operation may set `inputsUsed(parms, count)`: the input numbers it reads with these parms, out of `count` (fixed inputs plus multi-input wires). The cook evaluates parms first (it already does, for File Cache), cooks only those inputs and passes `undefined` for the others. Unset, every input is cooked, as before.
- The input list keeps its length, so input numbers stay as the operation expects. A node whose parms fail to evaluate cooks every input.
- The cache compares inputs as before: switching to another input changes the list, so the node recomputes; the input switched away from keeps its cache entry while it is alive.
- First user: **Switch** (multi-input, Select Input clamped to the wires there are). **Null** passes its input through, needing nothing new.

## Consequences

- An operation with `inputsUsed` must not read an input it did not ask for: it would see `undefined` as if unconnected.
- Problems of inputs not used do not appear, as in Houdini.

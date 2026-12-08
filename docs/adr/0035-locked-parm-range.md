# 0035: Locked ends of a parm's range

Status: accepted 2026-12-08.

## Context

`range` on an `int` or `float` parm template is a soft slider range: a typed value outside it is valid. A node type could not forbid a value its adapter cannot use (a negative count, a zero divisor, a mix above 1), so every adapter had to check it again and the user found out only at cook time ([issue #282](https://github.com/mishazawa/lovely-nodes/issues/282)). Houdini has one range per parm and a lock beside each end (HOM's `minIsStrict` / `maxIsStrict`): a Count with range 0–10 and its min locked slides over 0–10, takes 25 typed, and never goes below 0.

## Decision

- **Two optional flags on `ValueParmTemplate`, `lockMin` and `lockMax`,** lock the low and high end of `range`, as in Houdini. There are no separate hard numbers: the locked end is the slider's end, so a template cannot hold a slider wider than its hard range. A lock without `range` is a mistake in the node type: `createRegistry` throws on it (in a multiparm's block too). Other kinds ignore the flags.
- **Commands refuse a plain number past a locked end** with `parm-out-of-range` `{ parm, value, min?, max? }`, `min` and `max` the locked ends (soft ends absent): `node/create` and `parm/set`. The error already existed for a subnet's port count and a negative multiparm count; its `min` becomes optional. An expression is not checked, as for every other value check (ADR 0023).
- **`validate` reports one loaded from a file** as the problem `parm-out-of-range` `{ path, parm, value, min?, max? }` among the node's parm problems. Load itself accepts it (a file is data; the problem tells the user).
- **Tuples apply it per component** (each component's template carries the tuple's range and locks), and a multiparm block's parms per instance.
- **A multiparm's count** is described as an int with range 0–10 and `lockMin`, so the panel stops its slider and clamps its field at 0 the same way; it still refuses an expression.
- **The editor clamps** a typed, dragged or laddered number to the locked ends (`plainParmValue`, through which all three go), so the panel never sends a value a command would refuse. An expression typed into the field is stored as typed.
- Core exports `hardRangeOf(template)`, `outOfHardRange(template, value)` and `clampToHardRange(template, number)`.

## Consequences

- Saved graphs are unchanged (JSON format v1): the locks are the type's, never stored. A file holding a value past a locked end still loads and gets a problem.
- Code that reads `parm-out-of-range`'s `min` handles it being absent. A host that switches over `Problem['type']` exhaustively adds `parm-out-of-range`.
- Not done: a hard range different from the slider's, a range that depends on another parm.

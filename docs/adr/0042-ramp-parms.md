# 0042: Ramp parms (float and colour)

Status: accepted 2026-12-08; to be built through [#286](https://github.com/mishazawa/lovely-nodes/issues/286).

## Context

There is no way to edit a curve or a gradient as one parm: a thickness profile along a sweep, a colour by height. Houdini has Float Ramp and Color Ramp parms: a list of keys, each with a position from 0 to 1, a value (a number, or a colour) and the interpolation to the next key, drawn as a curve or a gradient that the user edits by dragging keys. Houdini stores a ramp as a multiparm: the count under the ramp's name and per key `ramp1pos`, `ramp1value` (a colour ramp: `ramp1c` as `ramp1cr`, `ramp1cg`, `ramp1cb`) and `ramp1interp`, so a reference can read one key. Tuples and multiparms are [ADR 0029](0029-tuples-and-multiparms.md), colour tuples [ADR 0036](0036-colour-parms.md). Evaluating a ramp for the graph is the host's job.

## Decision

Settled with the developer, one question at a time:

- **A ramp is a multiparm with a block the library generates**, stored flat as Houdini does (rather than one string parm holding JSON, which would hide the keys from references and expressions). The template is `{ name, label?, type: "ramp", ramp: "float" | "color", default?, help? }` (`RampParmTemplate`), `default` a list of keys `{ pos, value, interp? }` (`RampKey`, `value` a number or an `[r, g, b]` triple).
  - Stored: the count, an int parm `name`, as for any multiparm (a whole number from 0, never an expression); per key `name#pos` (float), `name#value` (float) for a float ramp or `name#c` (a colour tuple: `ramp2cr`, `ramp2cg`, `ramp2cb`) for a colour ramp, and `name#interp` (a menu). Labels `Point # Position`, `Point # Value` or `Point # Color`, `Point # Interpolation`.
  - `declaredParms` expands it through that block (`rampBlock(template)`), so `node/create`, load, `parm/set` of the count, `multiparm/insert` and `multiparm/remove`, `validate` (an unknown interpolation token is a menu problem) and references with their renumbering work unchanged. No new command, and the JSON format stays v1.
  - Unlike a multiparm's uniform block, key *i* of a new node takes the values of `default[i]`; a key added past the defaults takes the last default key's values. Without `default`, a float ramp starts with `(0, 0)` and `(1, 1)`, a colour ramp with black at 0 and white at 1, both `linear`.
  - **Keys are stored in the order they were made and never re-sorted**: dragging a key past its neighbour only changes its `pos`, so a reference to `ramp2pos` keeps naming the same key. Whoever reads the ramp sorts by position.
- **Interpolations are Houdini's tokens, four of them**: `constant`, `linear` (the default), `catmull-rom`, `monotonecubic`. Houdini's `bezier`, `hermite` and `bspline` need tangents (more parms per key) and can come later as new tokens without changing the format.
- **Core supplies the shape the panel draws**, `rampValueAt(keys, t)` (`ramp.ts`), pure, with `rampKeysOf(template, parms)` reading a node's keys (a key with an expression in its position or value is left out). Keys are sorted by position; before the first key the value is the first key's, after the last the last's; each segment uses its left key's interpolation; a colour interpolates per component. The host may use the same function so the panel and the result agree, or its own.
- **The Parameter panel** draws a float ramp as a curve and a colour ramp as a gradient strip, keys as handles, and below it the selected key's fields as ordinary rows (position, value or colour, interpolation; the other keys' parms are not drawn as rows).
  - A click on empty space adds a key there (a float ramp's value from the click's height, a colour ramp's colour from the gradient at that point): one `graph/edit` of `multiparm/insert` at the end and the `parm/set`s of its fields, so one history entry. The new key is selected.
  - **Dragging a key is the Parameter panel's drag gesture, widened to several parms of one node**: `parm/drag-start { path, parms }` and `parm/drag-step { inputs }` beside the one-parm form (`parm`, `input`), which stays. Each step sets every parm that changed, live as for a slider; the release is one history entry; Escape restores the values from before the press. A float key drags `pos` and `value`, a colour key `pos` only; `pos` is clamped to 0–1.
  - The selected key lives in the panel's memory (as the open tab of [ADR 0040](0040-parm-folders.md)), key 1 at first; the selected key's head steps through the keys, so a key that cannot be drawn (an expression in its position) can still be reached.
  - Delete or Backspace on the focused ramp, or the × on the selected key's head, removes the key (`multiparm/remove`, one entry). The panel never removes the last key; core still accepts a count of 0, which draws a flat 0 (black).

## Consequences

- `ParmTemplate` gains `RampParmTemplate` and `ParmKind` gains `"ramp"`; `holdsValue` is false for it, and the multiparm commands accept a ramp as a multiparm (`not-a-multiparm` refuses neither).
- The parm drag gesture carries a list of parms (`gesture.drag` is `{ kind: "parm", path, parms }`); the one-parm intents are the list of one.
- A ramp does not go inside a multiparm's block (no nesting, ADR 0029); it may sit in a folder.
- Not done: evaluating a ramp for the graph (the host's), tangents, editing several keys at once.

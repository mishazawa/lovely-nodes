# 0008: Multi-inputs

## Context
ffmpeg's `amix` and `concat` (and Houdini's Merge and Skeleton Blend) take a variable number of inputs. Stage 1 inputs are fixed: each has its own index, and an optional middle input may stay empty while a later one is wired. A variable-length input needs an order the user controls, no holes, and must not change the wire shape or JSON format v1 that agents already write.

## Decision
- Two kinds of input. **Fixed** inputs keep their index (unchanged from stage 1). A **multi-input** is an ordered list of wires that compacts when one is removed.
- A node type has zero or more fixed inputs (`inputs`) followed by at most one multi-input (`multiInput`), always last. A separate field rather than a flag on an input makes "at most one, last" hold by construction and leaves `inputs` meaning the fixed inputs, so code that only knows fixed inputs keeps working.
- **Flat numbering.** The multi-input's wires continue the input numbering: with one fixed input they are inputs 1, 2, 3, … A wire stays `{ from, to: { node, input } }`, identified by its `to` end; JSON format v1 is unchanged.
- The multi-input declares accepted port types like any input, and `min` (default 0). `validate` reports `too-few-inputs` when fewer than `min` of its wires receive something (a wire fed nothing through a bypassed node does not count). `minInputs` covers the fixed inputs only.
- `wire/connect` onto the multi-input at an index past its last wire **appends** at the end (the wire, event and inverse carry the index actually used). An occupied index is replaced, as for fixed inputs.
- `wire/disconnect` from the multi-input **compacts**: later wires shift down by one. `node/delete` compacts every multi-input the deleted node fed.
- New command `wire/reorder { node, from, to }`, flat input indices of two wires already in the multi-input: the wire at `from` moves to `to`, the ones between shift by one. Its inverse is `wire/reorder { from: to, to: from }`; it emits `wire:reordered`.
- The catalog stays closed under inversion without an insert mode: a compacting removal is undone by `wire/connect` at the end followed by `wire/reorder` from the end back to the original position.
- Events need no new fields: a `wire:disconnected` into a multi-input means the later wires shifted down. `node/delete` emits its `wire:disconnected` events highest input first per node, so applying them one by one compacts correctly.
- Load rejects a gap in a multi-input's range (`multi-input-gap`); any number of wires is fine. Commands keep the range gap-free.

## Consequences
- Saved graphs, the wire shape and every index-based helper (`effectiveSource`, loop checks, rename, display successor) work unchanged; a bypassed Merge forwards its first wire, which is input 0.
- Wire indices into a multi-input are positions, not stable identities: a view or tool that remembers one must follow `wire:disconnected` and `wire:reordered`.
- Undoing a disconnect takes two commands, so its inverse emits `wire:connected` then `wire:reordered`.
- The editor (#45) must draw a growing port list and offer reorder; adapters read multi wires as inputs `inputs.length` and up.

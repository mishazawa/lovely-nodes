# 0023: Expressions and parm references that survive rename

Status: accepted 2026-12-07; built 2026-12-07 through the issues listed in [Core: expressions and node references that survive rename](https://github.com/mishazawa/lovely-nodes/issues/148): #221 (PR #228), #222 (PR #227), #223 (PR #229), #224 (PR #231), #225 (PR #232), #226 (PR #230). `ARCHITECTURE.md`, `CONTEXT.md` and `docs/editor/` describe the built code. Node references ("Later") are not built.

## Context

`ARCHITECTURE.md` reserved room for expressions in parm values (`{ expr: string }`) and listed "Expression syntax" as an open decision. Nodes are identified by path (ADR 0003), so a reference to another node written inside a parm value must survive a rename or a reparent, or editing the graph would break it. The library ships no evaluation engine: what an expression means belongs to the adapter.

Settled in the map [Map: expressions and node references](https://github.com/mishazawa/lovely-nodes/issues/205); its closed tickets hold the reasoning and the rejected alternatives. Houdini is the reference; the findings are on the branch `research/houdini-references` (`docs/research/houdini-references.md`) with the developer's corrections in [How Houdini treats references on rename, copy and spare inputs](https://github.com/mishazawa/lovely-nodes/issues/206).

## Decision

### Expressions are text; core knows only the references in them

- A parm value may be an **expression**: `ParmValue = number | string | boolean | { expr: string }`. Its meaning (operators, functions, types, evaluation) belongs to the adapter; different adapters may have different languages.
- Core reads one thing in that text: **parm references**. It knows no other lexis of the adapter's language: no strings, no comments, no operators.
- References are stored only in the text. There is no separate list of references beside it: the JSON is written by hand and by agents, and two sources of truth would drift.

### The parm reference: `(ch path)`

- Written `(ch`, at least one whitespace, a path of `[A-Za-z0-9_./]`, optional whitespace, `)`. A Lisp-like form, the path unquoted (node and parm names are `[A-Za-z_][A-Za-z0-9_]*`, so a path never needs quoting). Example: `(* 2 (ch ../box1/sizey))`.
- The form is fixed by core and the same for every adapter. Rename, reparent, `validate` and the reference index work without the type registry, on nodes of unknown type too, and a file means the same with or without its adapter.
- The path is relative to the node holding the expression or absolute; its last segment is the parm name. `(ch tz)` reads the holder's own parm `tz`, as in Houdini.
- Every occurrence that fits the form is a reference, inside an adapter's string literal too; what stands before `(` does not matter (`a(ch ../x)` is a reference).
- The one escape: `\(ch` is not a reference. Core's substitution helper turns it into `(ch`; every other `\` belongs to the adapter. Known limit: a `\` directly before a real reference cannot be written.
- Text that does not fit the form is text, never an error: `max(ch ../a, 2)`, `(chair)`, `foo(ch + 1)`, an unclosed `(ch ../a`.
- **Substitution helper**: core hands the adapter each reference's span (the whole form, parentheses included) and its path; the adapter returns the replacement text.
- The lexer is a hand-written pure function; no library.
- Known limit, as in Houdini: a path built at run time by the adapter's language is neither rewritten nor seen as a reference.

### Rename, reparent, copy and paste rewrite references

- `node/rename` and `node/reparent` rewrite the affected references in the same command, as they re-key nodes and rewrite wires, in both directions: when the referenced node moves, and when the node holding the expression moves (its relative paths shift).
- Rule: resolve the path to an absolute one from its holder, map it through the moves, write it back in the same style (relative stays relative, absolute stays absolute).
- **Inverse**: the rename or reparent back, then an explicit `parm/set` with the old text for every rewritten parm. Rewriting back is not relied on: a non-normalised path (`../a/../b`) would not come back byte for byte, and command + inverse must give the original graph.
- **Events**: one `parm:changed` per rewritten parm; no new event type.
- **Delete rewrites nothing.** The reference dangles and `validate` reports it; undoing the delete brings the node back and the reference works again.
- **Copy, paste and duplicate** in the editor do as Houdini: a reference to a node outside the copied set keeps its original target, its path recomputed from where the copy lands; a reference to a node copied along points at that node's copy, following the paste's renaming; the style is kept. Pasted into a scene where the original targets do not exist, outside references become broken. The editor's clipboard fragment is re-rooted at `/`, so this is needed for references to survive at all.
- One pure core function does every rewrite (the holder's old and new path, the mapping of moved targets); `node/rename`, `node/reparent` and the editor's copy, paste and duplicate all use it. Collapse and extract are transactions of `node/reparent` and inherit it.

### Scope and dependencies

- A reference may point anywhere in the graph, in any direction: neighbours, a subnet's own parms (`(ch ../amount)`), out across levels, into another subnet from outside. As in Houdini. No command refuses a reference.
- Wires and references form no common cycle: a reference makes a parm depend on a parm, a wire makes a node's output depend on its inputs' outputs, and no parm depends on an output. `wire/connect`'s loop check ignores references.
- References do not pull nodes into a compile: the adapter reads parm values, not outputs.
- A derived **reference index** ("who references whom"), modelled on the wire index (ADR 0020), serves the rewrite and `validate`. Its shape is settled in the implementation issues.

### Validation

- **`broken-reference`**, one problem per broken reference, on the node and parm holding the expression: `{ type, path, parm, reference, target, reason }`, where `reference` is the path as written, `target` the resolved absolute parm path (`null` when the path climbs above the root), and `reason` one of `"no-node"`, `"no-parm"`, `"above-root"` (for `describe-problem`; it stays one kind, as Houdini reports one error). A target parm exists when the target node holds it; the type registry is not asked.
- **`reference-cycle`** on every parm in a parm-to-parm cycle, a self-reference included: `{ type, path, parm, cycle: { path, parm }[] }`. Reported only: a cycle also closes through rename, reparent, undo and load, and a refusal could land on an inverse and break undo (ADR 0004; Houdini flags cycles, it does not refuse them).
- No syntax checks: the expression's syntax belongs to the adapter at evaluation.
- A compile fails on these problems upstream of its target like on any other problem.

### JSON format and parm kinds

- The format stays **v1**; the object form becomes valid in it. A loader of an earlier release rejects a file holding an expression as `malformed`; acceptable while the format has no users.
- The loader accepts an object with exactly one key, `expr`, holding a string; anything else (no `expr`, a non-string, extra keys) is `malformed`. Extra keys are rejected, not dropped, so a round trip never loses data. An empty `expr` is allowed. Save writes the object as it is.
- Any parm kind may hold an expression (`int`, `float`, `string`, `toggle`, `menu`); the adapter coerces the result. `parm/set` accepts `{ expr }` on any parm except those fixed at creation (a subnet's `inputs`, `outputs`). Checks on the value (its kind in `parm/set` and `validate`, a menu token not in the list) are skipped for an expression.

### Current consumers react minimally

- ffmpeg compile reports a compile problem `expression-unsupported` on the parm and substitutes nothing.
- The Parameter panel shows an expression's text read-only, marked as an expression; editing the field replaces it with a plain value through `parm/set`. (Superseded by [ADR 0028](0028-typing-expressions-and-pasting-references.md): expressions are typed and edited in the panel.)
- `describe-problem` gets texts for `broken-reference`, `reference-cycle` and `expression-unsupported`.

### Later: node references

A reference to a whole node (Houdini's spare inputs) is needed only where an adapter reads a node's result, not its parms; no current adapter can (the ffmpeg adapter only compiles). It arrives with the first adapter that evaluates (build123d) as a new form beside `(ch path)`, through a new JSON format version whose migration escapes the new form's occurrences in old files (`(op …)` → `\(op …)`). Nothing is reserved now: reserving every `(<name> path)` would claim text in Lisp-like adapter languages. When digital assets arrive, a `validate` warning for references out of a locked asset fits Houdini, which warns there.

## Doc edits (land with the code)

- `docs/ARCHITECTURE.md`
  - "Open decisions": "Expression syntax" replaced by a pointer to this ADR now; nothing else changes before the code.
  - "Data model", **Parms**: `ParmValue` gains `{ expr: string }`; expressions, `(ch path)`, the escape, what core reads and what it leaves to the adapter.
  - "Data model", **Validation**: `broken-reference` and `reference-cycle`.
  - "Data model": a **References** item: rewriting on rename, reparent, copy and paste; scope; the reference index.
  - "Command catalog": `node/rename` and `node/reparent` rewrite references (effects and inverses); `parm/set` accepts `{ expr }` on any kind except parms fixed at creation and skips value checks for it.
  - "Event catalog": `parm:changed` also from `node/rename` and `node/reparent`.
  - "Serialization": the object form in v1 and its loading rules.
  - "ffmpeg compile": `expression-unsupported`.
  - "MVP scope", "Later": the expression system is in; node references stay later.
- `CONTEXT.md`: **Expression** and **Parm reference** are in already; nothing else.
- `docs/editor/selection.md`, "Copy and paste": references on copy, paste and duplicate.
- `docs/editor/network-view.md` and "editor" in `ARCHITECTURE.md`: the Parameter panel's read-only expression field.

## Consequences

- A rename, reparent or paste never breaks a reference; delete leaves it broken and visible.
- Core stays free of any expression language; each adapter brings its own and gets references located and substituted for it.
- The JSON stays readable and writable by hand: `(* 2 (ch ../box1/sizey))` needs no quoting or escaping inside a JSON string.
- Houdini users write `ch("…")` by habit; ours is `(ch …)`.
- A new reference form costs a format version and a migration.

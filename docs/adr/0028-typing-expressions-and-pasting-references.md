# 0028: Typing expressions and pasting references in the Parameter panel

Status: accepted 2026-12-08; built through [#251](https://github.com/mishazawa/lovely-nodes/issues/251).

## Context

ADR 0023 gave parms expressions (`{ expr }`) with `(ch path)` references that survive rename, reparent, copy and paste, but the Parameter panel only showed an expression read-only: typing into the field replaced it with a plain value. An adapter's users (123dini first) could make an expression or a reference only by editing the scene JSON by hand. Houdini is the reference: text typed into a number field that is not a number is an expression; string expressions go between backticks; RMB on a parm offers Copy Parameter, Paste Relative References, Paste Copied Values and Delete Channels.

## Decision

- **Typing.** Int and float fields are text fields. Committed text that is a value of the parm's kind is that plain value; empty text is nothing; any other text is `{ expr }` of the trimmed text. Menus and toggles read their text the same way (a token; `1`/`true`/`on`, `0`/`false`/`off`). In a string field a value wholly wrapped in backticks is the expression between them; mixed text with embedded backticks (Houdini's `` box_`$F`.bgeo ``) stays a literal, since it would need a template form in core.
- **Backslash escape** (open question 2): a leading backslash before a wholly backticked string makes it a literal, and one backslash is removed, so the field can show every literal (`parmFieldText` adds the backslash) and committing a field unchanged changes nothing.
- **An expression is edited in place**: its text in a text field marked `expr`; a toggle or menu gets that field from Alt+E (open question 4) or the context menu's Edit Expression. Escape puts back what the parm holds. A slider or ladder drag never makes an expression.
- **Problems on the field**: `validate`'s `broken-reference` and `reference-cycle`, and an adapter's problem naming the parm, colour the field and are its tooltip. The editor gives the text no meaning beyond `(ch path)`.
- **Context menu** on a parm's row: Copy Parameter, Paste Relative Reference, Paste Absolute Reference, Paste Value, Edit Expression (toggle, menu), Delete Expression, Revert to Default.
  - The copied parm lives in the editor store (`copyParm`, `getCopiedParm`) beside the state, like the host's problems: not saved, not undone, no notification; it follows a rename or reparent of its node. Copy also writes `(ch /abs/path)` to the system clipboard as text. Reading the system clipboard back would need a permission prompt, so the paste items use the store's copy.
  - Core exports `referencePathBetween(holder, target)`, the relative path that `rewriteReferences` already wrote, so the editor and adapters build reference text the same way.
  - **Paste Value from a parm holding an expression** (open question 3) pastes the expression, its references rewritten for the new holder with `rewriteReferences` and nothing moved, so each keeps its target, as a node paste does. A plain value is converted to the receiving kind through its text, and greyed when it is no value of that kind.
  - **Delete Expression** (open question 1): the editor cannot evaluate, so the host may supply `evaluateParm(path, parm)` (option of `mountParmPanel` and `mountEditor`); its value is kept when it is of the parm's kind, else the parm goes back to its template's default.
  - Each action that sets is one `graph/edit` holding one `parm/set`: one undo entry, and no new intent, since what is pasted depends on the copied parm, which is not part of the editor state.
- Multi-node paste and showing the host's evaluated value while the field is not focused (`parmDisplayValue`) are left for later.

## Consequences

- `parseParmInput` now returns an expression for text that used to be refused, so `parm/edit` with such text sets an expression instead of changing nothing.
- `PanelParm` gains `problems`; `EditorStore` gains `copyParm` and `getCopiedParm`.
- A literal string wholly wrapped in backticks is shown with a leading backslash in its field.

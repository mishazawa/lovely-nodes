# 0027: String parms with a menu the host supplies

Status: accepted 2026-12-08; built in [#249](https://github.com/mishazawa/lovely-nodes/issues/249).

## Context

A procedural-modeling host (123dini) has a Group parm on most nodes, a pattern such as `top p0-3 ^5`. Houdini puts a menu arrow beside it listing the groups of the node's input geometry, so the user picks an existing group instead of typing its name. A `string` parm had no suggestions, and a `menu` parm's items are fixed in the node type, so they cannot follow the cooked geometry. The host could only add such a menu by reaching into `@lovely-nodes/editor/internals`. What the choices are is the host's: nothing about geometry belongs in lovely-nodes.

## Decision

- **A template hint, `menu: "replace" | "toggle"`** (`StringMenuMode`), on a `string` parm, like `multiline`: other kinds ignore it, the value stays one plain string, and commands, `validate` and the JSON format do not change. `replace` puts the picked token in place of the text; `toggle` adds it at the end of the whitespace-separated tokens when absent and removes every occurrence when present (Houdini's group menus), joining them with single spaces. The text stays free to edit.
- **The host supplies the choices when the menu opens**: `parmMenuItems(path, parm) → readonly { token, label? }[]` (`ParmMenuItems`, `ParmMenuItem`), an option of `mountParmPanel` and `mountEditor`. It is called on every opening, never cached, so the list can follow each cook. It is a panel option, not an editor-store one: only the panel asks for choices, and an agent sets the text directly with `parm/edit`. Without it the parm is a plain text field, with no menu button.
- **A pick is an ordinary `parm/edit`** of the text the pick makes from what the parm holds at that moment (a field being left commits first; an expression counts as empty text, so a pick replaces it with a plain value). One history entry; no new intent, command or event.
- **The panel draws a `▾` button beside the field** (one-line, multi-line or expression). Its menu is a fixed-position list on `document.body`, so the panel's deferred redraws (a cook's `setProblems`, an edit elsewhere) leave it open; it closes on a pick, Escape, Tab, a press elsewhere, the window losing focus or the panel moving to another node. It checks the items the text holds (toggle) or the one equal to it (replace). An empty list shows one greyed "nothing to pick" row. Arrows and Enter pick from the keyboard, and the keyboard goes back to the button on close.

## Consequences

- A host gives a parm `menu` in its node type and passes `parmMenuItems` to `mountEditor`; it decides per node and parm, so one function serves every group-like parm.
- The pure pieces (`parmMenuRows`, `pickParmMenuItem`) and the widget (`openParmMenu`) are in `/internals`; `PanelParm` gains `hostMenu`.
- Not yet: choices grouped under headings, a menu on parms of other kinds, a filter typed into the open menu. Each would be a new optional field or option.

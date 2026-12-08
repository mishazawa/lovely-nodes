# 0026: Button parms tell the host

Status: accepted 2026-12-08.

## Context

A host needs buttons on a node: a File Cache's "Save to Cache", a File node's "Reload" (Houdini's button parms). Pressing one is an action the host performs (store the geometry coming in, read a file again), not an edit of the graph. None of the parm kinds fit: `int`, `float`, `string`, `toggle` and `menu` each hold a value, and every change of a value is a `parm/set` with an undo entry, which a host's cook cache treats as a change of the graph ([issue #243](https://github.com/mishazawa/lovely-nodes/issues/243)).

## Decision

- **A new parm kind, `button`.** `ParmTemplate` becomes a union: `ValueParmTemplate` (the five kinds that hold a value, `ValueParmKind`, with `default`, `menuItems`, `range`, `multiline`) and `ButtonParmTemplate` (`{ name, label?, type: "button", help? }`, no default). `holdsValue(template)` tells them apart.
- **A button holds nothing in the graph.** `node/create` gives it no entry; a value for it in `node/create` or `parm/set` is refused with the new `CommandError` `parm-is-button`; loading a file drops a value stored under a button's name; `validate` has nothing to check. There is nothing to save, load or migrate.
- **A press is an intent, not a command:** `parm/press { path, parm }`. The editor store checks that the node's type declares `parm` as a button, then calls the host's `onParmPress({ path, parm })` (an option of `createEditorStore` and `mountEditor`, type `ParmPressListener`). The graph, the editor state and the history stay as they were and nothing is notified, so a press adds no undo entry and leaves the host's cook cache alone. It is refused, with a message, while a gesture runs and when there is no such button; without `onParmPress` a press does nothing. An agent presses a button the same way the panel does.
- **The Parameter panel draws a button** on its own row, its label as the button's text and its `help` as the tooltip, the label cell left empty (as in Houdini). It is a native `<button>`, so Tab reaches it and Enter or Space presses it.

## Consequences

- Code that reads `default`, `menuItems`, `menuLabels`, `range` or `multiline` from a `ParmTemplate` narrows it first (`holdsValue`, or `type !== "button"`); `PanelParm.value` is `null` for a button.
- A host that switches over `ParmKind` or `CommandError['type']` exhaustively adds the `button` and `parm-is-button` cases.
- Not yet: a button the host disables (nothing to save), a button inside a multiparm block, a button that holds a value. Each would be a new optional field.

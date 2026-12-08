# Keymap and fixed pointer gestures

Part of the editor spec; the rules every part follows are in [ARCHITECTURE.md](../ARCHITECTURE.md), the other parts are listed there under "editor".

- **Configurable keys:** the editor option `keymap` maps action names to key combos and partly overrides the defaults below. `Mod` is Cmd on macOS and Ctrl elsewhere. Pointer gestures and their modifiers are fixed and cannot be configured. Keys are ignored while the Tab menu or an in-place text editor has focus. Auto-repeat is ignored for the hold keys.
- **Built (#129):** `keymap.ts` is pure: `parseCombo` reads `"Mod+Shift+Z"` (case-insensitive; modifiers `Mod`, `Cmd`/`Meta`, `Ctrl`, `Alt`/`Option`, `Shift`; key aliases such as `Esc`, `Space`), `resolveKeymap(keymap, platform)` fills in `DEFAULT_KEYMAP` and throws on an unknown action or an unreadable combo, `matchKey(press, keymap, textFocused)` returns the action of the first binding whose key and exact modifiers match. A given action replaces all its defaults (an empty list unbinds it). A letter or digit combo also matches by physical key (`KeyboardEvent.code`) when the typed key is not a Latin letter or digit (another layout, an Alt symbol). Mod is strict: on macOS Ctrl+Z is not undo. The network view turns the matched action into an intent or a method of the editor store (below); `keyAction` and `boxNoteKeyAction` (pure, still exported) take the matched action, not the raw key. The view keeps the hold key that is down (set on keydown, cleared on its keyup or window blur) and sends it as the `mode` of the next `pointer/down` (`"knife"`, `"wire-stroke"`); the step never sees the key. Letting go of it, or the window losing focus, before the button is `gesture/cancel`. `cancel` while a gesture runs is `gesture/cancel`, as a pointer cancel is: the editor store takes back what the gesture sent (an Alt+drag duplicate's copies) and puts back the positions, boxes, notes and selection from before the press; nothing is recorded. Without a gesture it is `overlay/close`. While a gesture runs, the editor store refuses every other action's intent (and undo, redo) with a toast, except `frame`.

| Action (`keymap`) | Default | Does | Becomes |
|---|---|---|---|
| `undo` / `redo` | Mod+Z / Mod+Shift+Z | undo / redo | `editorStore.undo()` / `redo()` |
| `selectAll` | Mod+A | select every node of the current network | `selection/all` |
| `copy` / `cut` / `paste` | Mod+C / Mod+X / Mod+V | clipboard | copy: clipboard write; cut: clipboard write + `selection/delete`; paste: clipboard read, then `fragment/paste` |
| `delete` | Delete, Backspace | delete the selection (heals a chain), or the selected wire, box or note | `selection/delete` |
| `tabMenu` | Tab | node creation menu; while dragging a wire out of an output, the menu at its end, its pick wired from that output | the Tab menu (its pick is `node/add`) |
| `enter` / `up` | I / U | enter the current subnet / go up | `network/enter` (the current node) / `network/up` |
| `frame` | H | frame the network | `view/frame` |
| `collapse` | Shift+C | collapse the selection into a subnet | `selection/collapse` |
| `networkBox` | Shift+O | network box around the selection | `box/create` |
| `layout` | L | lay out the selected nodes, or the whole network with none selected | `layout/arrange` |
| `colour` | C | the node colour palette at the pointer, for the selected nodes (ADR 0033); a note with none selected | `overlay/colour-palette`, its pick `selection/colour` |
| `shape` | Shift+Z | the node shape palette at the pointer, for the selected nodes but dots (ADR 0034); a note with none | `overlay/shape-palette`, its pick `selection/shape` |
| `stickyNote` | Shift+P | sticky note at the pointer | `note/create` |
| `bypass` | Q | toggle bypass on the selected nodes (on all unless every one has it, then off; dots skipped) | `selection/toggle-flag` `bypass` |
| `template` | W | move template to the selected node, off its siblings (off it when only it has it); nothing unless exactly one node is selected | `selection/template` |
| `templateAdd` | Shift+W | toggle template on the selected nodes, the way Q does bypass | `selection/toggle-flag` `template` |
| `lock` | none | toggle lock on the selected nodes, the same way | `selection/toggle-flag` `lock` |
| `display` | R | display flag on the selected node; nothing unless exactly one node (not a dot) is selected | `selection/display` |
| `knife` (hold) | Y | cut wires with a stroke | `mode: "knife"` of the next `pointer/down` |
| `wireStroke` (hold) | J | wire many nodes in one stroke | `mode: "wire-stroke"` of the next `pointer/down` |
| `cancel` | Esc | cancel the current gesture, or close a menu | `gesture/cancel`, or `overlay/close` |

- **Fixed pointer gestures:**

| Gesture | Does |
|---|---|
| left-drag a node | move it (with the selection); dropped on a wire, insert it |
| left-drag from an output, let go of on empty space | the Tab menu there; its pick is wired from that output |
| hold Shift while dragging | suppress drop-onto-wire |
| shake while dragging | shake the node or set out of its chain |
| Alt+drag a node | duplicate |
| left-drag empty space | box select (Shift adds, Cmd removes) |
| click / Shift+click / Cmd+click | select / add / remove |
| double-click a subnet / node name / box title / note | enter / rename / edit the text |
| click a flag strip / Shift+click template | toggle it (display and template move to the node) / toggle template on that node alone |
| Alt+click a wire | insert a dot |
| right-click | node context menu; on empty space, the Tab menu |
| middle-drag, Space+left-drag / wheel | pan / zoom |
| middle-drag a number parm (Parameter panel) | ladder: up/down picks the step, sideways changes the value |

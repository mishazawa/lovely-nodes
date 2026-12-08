# Subnets in the editor

Part of the editor spec; the rules every part follows are in [ARCHITECTURE.md](../ARCHITECTURE.md), the other parts are listed there under "editor".

## Navigation

Settled in the map ticket "Subnet navigation UX" (#62) by a prototype: variant A of branch `prototype/subnet-navigation`, the Houdini model.
- **One network at a time.** The network view shows the *current network*, a path held in editor state (`/` at start). Scene, gestures, selection and the Tab menu all work on that network only.
- **In and out.** Double-click or **I** on a subnet makes it the current network; **U** (or the ↑ button) goes to the parent and selects the subnet just left. A path bar above the view (`/ › grade › flips`) jumps to any ancestor with one click.
- **View per network.** Translate/scale is kept per network path and restored on return; a network seen for the first time is framed as with **H**. The current network and the per-network views persist with the rest of the editor state.
- **Tab menu** creates nodes in the current network; it offers `subnet_input` and `subnet_output` only inside a subnet (ADR 0012).
- **Viewer** follows the current network (ADR 0019, "What the viewer shows"): inside a subnet the playground compiles that subnet's display node, whether or not the subnet has a `subnet_output` (which only decides what the subnet gives to the outside); at the root, the root's display node. Entering or leaving a subnet recomputes the command, and the command panel names the shown node when it is not in the root network (`ffmpeg command (display node: /sub1/vflip1)`). A network without a display node shows "no display node to compile".
- **Parameter panel** shows the selected node of the current network; for a subnet it also lists what feeds each of its inputs. Under the node name: the type's label and reference, then its description; a parm with `help` shows it as the label's tooltip (ADR 0017).
- **Boundary drawing.** Outside, a subnet node shows its input dots numbered from 1, unwired ones dimmed. Inside, a `subnet_input` node is labelled with its input number and the outer source feeding it (`input 1 ← file1`).
- Not chosen: columns (each path level side by side). Kept as a later idea: inline expand (variant C), a subnet opened in place as a frame on the parent canvas; see "Later" in [ARCHITECTURE.md](../ARCHITECTURE.md).

## Editing

Settled in the map ticket "Subnet commands and undo" (#61); ADR 0014.
- **Collapse**: Shift+C collapses the selection into a subnet (the intent `selection/collapse`: one transaction from `collapseIntoSubnetCommands`, one history entry). The moved nodes keep their relative layout inside; the subnet lands at their centre and becomes the selection.
- **Extract**: an "Extract contents" button in a subnet's Parameter panel dispatches `subnet/extract`, which runs `extractSubnetCommands` (one history entry); the children land where the subnet was, keeping their relative layout, and become the selection. It is also in the subnet's context menu; it has no key (see [gestures.md](gestures.md) and [keymap.md](keymap.md)).
- **New subnet** from the Tab menu: one transaction creates the subnet with 4 `subnet_input` nodes (1–4) in a row at the top and one `subnet_output` at the bottom.
- **Undo inside a subnet** stays in the current network, as Houdini does; if that network no longer exists (undoing a collapse), the view goes up to the nearest existing ancestor. An undo or redo that changed another network says so in its notification's `message` ("Undo: delete hflip1 in /"), which the network view shows as a toast: `historyNote` derives it from the entry's commands and moved positions when none of them is in the network shown after the step. Planner refusals (collapse of a loop, of a boundary node) are the refused intent's message, shown the same way. Entering, going up and the path bar are the intents `network/enter`, `network/up` and `network/go`; they are not history entries.

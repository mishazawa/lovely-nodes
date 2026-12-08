# 0038: Node picker for node parms

Status: accepted 2026-12-08.

## Context

A `node` parm ([ADR 0030](0030-blocks-and-node-parms.md)) was a text field holding a path: the user had to type `../block_end1` ([issue #285](https://github.com/mishazawa/lovely-nodes/issues/285)). Houdini's Operator Path parm has a node chooser (a tree of the scene, filtered by `opfilter`) and takes a node dragged from the network onto the field.

## Decision

- **A picker button (`⌖`) beside every editable `node` parm's field** opens a box on `document.body` with a search field over the graph's nodes as an indented tree, in path order (`nodePickerRows`). Typing narrows it to the nodes whose path holds the text (ignoring case); a node that does not fit is listed greyed only when a node that fits is inside it, so the tree leads there. The node the parm names is highlighted. Arrows, Enter, a click pick; Escape, Tab, a press elsewhere close. A pick writes the shortest path from the holder (`nodePathBetween`, `.` for the holder itself) as one `parm/edit`, so one undo entry.
- **A template may narrow the picker:** `nodeTypes?: readonly string[]` on `ValueParmTemplate` (`node` kind only). An entry without its version (`ffmpeg::block_end`) fits every version of that type, one with it (`ffmpeg::block_end::v1`) only that version, so a type's new version does not break filters (agreed with the developer). It is data for the editor only: a typed path naming another type is valid, and commands and `validate` do not read it. The ffmpeg Block Begin's link offers only Block Ends.
- **Dragging a node from the network view onto the field** writes its path the same way. The two DOM modules stay apart through a small contract (`node-drop.ts`): a field carrying `data-node-drop` is a drop target; the network view, on releasing a node drag outside itself over such an element, cancels the drag (the nodes go back, no history entry) and dispatches a bubbling `ln-node-drop` CustomEvent with `detail: { path }` (the current node when it is dragged, else the first dragged node, `droppedNodePath`). The panel's field takes it as a pick.

## Consequences

- `ValueParmTemplate` gains `nodeTypes`, `PanelParm` gains `nodeTypes`. Saved graphs and core's behaviour do not change.
- A host mounting the network view and panel apart (`mountNetworkView`, `mountParmPanel`) gets the drop with no wiring, since it goes through the DOM; another drop target of its own can take part by carrying `data-node-drop`.
- Not done: dragging a node onto a parm of another kind (a reference), a picker that follows the network view's current network.

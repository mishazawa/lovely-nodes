# 0015: Dots are core nodes; boxes and notes are editor data; one scene file

## Context
Houdini's network editor has three cosmetic items: network boxes (a titled, coloured frame around nodes that can collapse), sticky notes, and dots (a point on a wire that one source can fan out from). ADR 0003 keeps UI data out of core and the saved graph, and ADR 0013 gave the editor its own history, so editor data is undoable. Saving the graph alone already loses positions; boxes and notes would be lost too. Settled in the stage 2 map ticket "Network boxes, sticky notes and dots" (#65).

## Decision
- **A dot is a core node**, `core::dot::v1`: 1 input and 1 output, typed `*`; its output feeds any number of wires and carries whatever reaches its input. It has no display or bypass flag and display never moves onto it. `validate` looks through it as through a bypassed node; compile removes dots in the step that flattens subnets, before rewrite passes. Dots are ordinary nodes in JSON v1. Chosen over editor-only routing points because the developer wants a dot to behave like a node: wire in, wires out, rewire by plugging a new source in.
- **Network boxes and sticky notes are editor data**, next to node positions, per network. A box: rectangle, title, colour, collapsed flag; membership is stored as node → box (one box per node, no nested boxes for now). A note: rectangle, plain text, colour, collapsed flag, optional box. The editor follows rename and delete events for them as it does for positions; every change is an entry in the editor history.
- **One scene file.** Save writes `{ graph, editor }`: `graph` is format v1 JSON exactly as core saves it; `editor` has its own `version` and holds positions, boxes, notes and per-network views. Load accepts a scene file or a bare graph (laid out automatically). Core only ever reads `graph`.

## Consequences
- Agents writing JSON see dots as nodes (`dot1`, …) and may create them; they never see boxes or notes.
- Nested boxes can come later by giving a box an optional parent box, without changing membership.
- The editor section of the scene file needs its own migrations, independent of core's format version.

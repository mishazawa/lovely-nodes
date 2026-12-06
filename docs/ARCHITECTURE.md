# Architecture

Single source of truth for layers, module responsibilities, data model, the command and event catalog, and dependency rules. A change that shifts any of this updates this file and adds an ADR in `docs/adr/` in the same change.

## What this is

A TypeScript library for building node-graph editors that feel like Houdini's network editor (web first):
- Tab menu with fuzzy search by label, type name, alias or initials (`ctp` → Copy to Points); creates the node under the cursor, wired to the selection.
- Fast wiring: drop a node onto a wire to insert it, cut wires with a drag gesture, shake a node to disconnect it.
- Node flags: bypass, display, template, lock.
- Subnets addressed by paths (`/video/rotate1`), with dive-in/out navigation and breadcrumbs.
- Network boxes, sticky notes, dots for wire routing.
- Parms live in a separate Parameter panel, so nodes on the canvas stay small.

The library models and edits graphs. What a graph *means* belongs to the application: **the library ships no evaluation engine.**

## Packages and dependency rules

npm workspaces (see [ADR 0001](adr/0001-stack-and-package-layout.md)):

| Package | Role | May depend on | Platform APIs |
|---|---|---|---|
| `packages/core` | headless graph model | no workspace package | standard JS only (runs in browser and Node) |
| `packages/editor` | canvas + panels | `core` | DOM |
| `packages/adapter-ffmpeg` | ffmpeg domain | `core` | standard JS (compile runs in the browser); Node only in its integration tests |
| `playground` | Vite test pages per scenario; never runs ffmpeg | any | browser |

No runtime dependencies. Layering is enforced by package dependencies.

## core

- **Graph model**: nodes, wires, subnets, paths, flags, parms. Leave room for expressions in the parm data model (later: `ch("../box1/sizey")`-style references).
- **Commands** are the only way to mutate the graph. Pure: `applyCommand(graph, command, types) → { graph, inverse, events }`. One user gesture = one transaction = one entry in the editor's history.
- **Events**: structural (`node:created`, `wire:connected`, `flag:changed`, `parm:changed`, ...).
- **Store**: the one stateful edge in core — holds the current graph, applies commands, dispatches events. Undo history lives in the editor (ADR 0013).
- **Node type registry**: node types are data (schema of inputs, outputs, parms, port types). Adapters register them, often generated from an external source (`ffmpeg -h filter=<name>`, Python introspection of build123d).
- **Serialization**: versioned JSON. This format is the contract between programs (agents and other apps read and write it directly); changes are versioned and older versions must still load.
- **Traversals**: topological sort, downstream sets, dirty propagation (marking only, never evaluating).
- **Rewrite passes** ([ADR 0011](adr/0011-rewrite-pass-contract.md)): core supplies chain matching (`findChains(graph, isFoldable)`: maximal upstream runs of foldable nodes whose outputs each have one consumer) and replacement (`replaceChain`, which rewires both ends and returns a `Rewrite`: the new graph, the origins of new nodes, and `replacedBy`, the stand-in for the chain's last node); adapters supply the rules (a `RewritePass` is a name plus a pure `run` built from a predicate on the node and a fold; several replacements in one pass combine with `composeRewrites`). Passes run only inside compile, on a copy, in a fixpoint loop (`runRewritePasses`) with an iteration limit; a runaway pass is a `rewrite-limit` compile problem naming it.

Core works with no UI: a script or agent builds a graph through commands and saves the JSON.

### Data model

Vocabulary is defined in [CONTEXT.md](../CONTEXT.md). Rationale: [ADR 0003](adr/0003-nodes-addressed-by-path.md).

- **Identity is the path.** A node is identified by its path (`/video/rotate1`); there are no hidden ids. The root network is `/`.
- **Flat, keyed by path.** The graph holds a flat table of nodes keyed by path, and a flat collection of wires. A subnet is a node whose children live at paths below it.
- **Rename re-keys.** Renaming a node re-keys it and every descendant, and rewrites every wire that refers to those paths, inside one command, so its inverse restores all of it.
- **Names.** Letters, digits and `_`; not starting with a digit; unique among siblings. A new node is named from its type plus the lowest free number (`transpose1`). An explicit name that is taken (on create or rename) is not rejected: its trailing digits, if any, are replaced by the lowest free number for the remaining stem, as in Houdini (`node1` taken → `node2`; `node` taken → `node1`); the command result and event carry the name actually used.
- **Node type reference.** `namespace::name::vN`, e.g. `ffmpeg::transpose::v1`; the namespace is the adapter. A node type declares its fixed inputs, an optional multi-input, outputs (each with an optional display label), `minInputs` (how many leading fixed inputs are required, as in Houdini; may be 0; defaults to all) and parm templates. Optional display data ([ADR 0017](adr/0017-node-type-labels-and-help.md)): `label` (`Flip Horizontal`), `description` and `aliases`; never saved in graphs, and nodes are still named after the type (`hflip1`). `nodeReferenceMarkdown(types, { title, intro })` renders a reference page from them. Handling nodes of an older type version belongs to the JSON format decision.
- **Ports by index.** Inputs and outputs are numbered from 0. An input takes at most one wire; an output can feed many. A wire is `{ from: { node: Path, output: number }, to: { node: Path, input: number } }` and is identified by its `to` end. Both ends are in the same network.
- **Multi-inputs** ([ADR 0008](adr/0008-multi-inputs.md)). Besides its fixed `inputs` (each keeps its index; an optional one may stay empty), a node type may declare one `multiInput: { accepts, label?, min? }`, always after the fixed inputs: an ordered list of wires (Houdini's Merge). Numbering is flat: its wires continue the input numbering (with one fixed input they are inputs 1, 2, 3, …), so the wire shape is unchanged. The list has no gaps: connecting past its end appends, removing a wire compacts it, and `wire/reorder` changes the order.
- **Parm templates.** A node type describes each parm Houdini-style: `{ name, label?, type: "int" | "float" | "string" | "toggle" | "menu", default, menuItems?, menuLabels?, range?, help? }`; `help` is the editor's tooltip and the reference page's text (ADR 0017). A menu value is stored as one of its `menuItems` tokens (a string); `validate` reports a token not in the list. Tuples (`size` > 1, as Houdini's parm tuples), hard `min`/`max`, folders and visibility conditions come later as new optional fields.
- **Parms.** A node stores every parm its type declares, filled from the defaults at creation, so changing a type's defaults never changes saved graphs. Stage 1 `ParmValue = number | string | boolean`; expressions arrive later as an added object form (`{ expr: string }`).
- **Flags.** `flags: { display?: true; bypass?: true }`; missing means off, and new flags are added the same way without a format migration. Display works as in Houdini: a non-empty network always has exactly one display node. The first node created in a network gets it; setting it on a node clears it on the siblings; deleting the display node moves it to the node wired into its input 0, else to the first remaining sibling by name (dots are skipped, see Dots); it cannot be cleared without setting it elsewhere. All of this happens inside the same command.
- **No UI data in core.** Position, color, shape and other cosmetics are owned by the editor, which keeps its own table in step by following core's rename and delete events. A graph saved by core carries no layout; the editor's history covers both graph and layout (ADR 0013).
- **Port types (hybrid).** Every port declares a type, a string the adapter defines (`video`, `audio`; later `Part`, `Sketch`, …); core compares strings and gives them no meaning. An output produces exactly one type; an input declares the set it accepts, where `*` accepts anything. Types never block an edit: `connect` and loading always succeed regardless of type. Types serve the UI (wire colour, Tab-menu filtering, port choice on drop-onto-wire) and `validate`. Rationale: [ADR 0004](adr/0004-hybrid-port-typing.md).
- **Validation.** `validate(graph)` is a pure function returning problems attached to node paths: type mismatches on wires; an empty required input (unwired, or fed "nothing" through a bypassed node with an empty input 0); a multi-input with fewer than `min` wires that receive something. An empty optional input is not a problem. A bypassed node is a pass-through ([ADR 0016](adr/0016-bypass-is-a-pass-through.md)): nothing on it is type-checked, and its consumers are checked against the type it forwards (what reaches its input 0), so a mismatch shows on the consumer. A compile fails only on problems in the compile target and its upstream nodes; problems in other branches do not block it. No generic ("same as input N") port types in stage 1: ffmpeg keeps `split` and `asplit` as separate node types.
- **Subnets** ([ADR 0012](adr/0012-subnet-model.md), [ADR 0014](adr/0014-subnet-ports-and-commands.md)). `core::subnet::v1` has `inputs` (min 4) and `outputs` (min 1) ports, typed `*`, fixed when the node is created (int parms that `parm/set` refuses); `portsOf(node)` gives any node's ports. Inside, `core::subnet_input::v1` nodes (parm `input`) stand for its inputs and `core::subnet_output::v1` nodes (parm `output`) for its outputs; without one, output 1 falls back to the inner display node. Both are valid only inside a subnet. Core exports these three types as `coreNodeTypes`, registered next to an adapter's. `validate` checks types through the boundary as it does through bypass (`effectiveSource` follows bypass and boundaries), and reports a boundary node outside a subnet or naming a port the subnet lacks, a consumed subnet output with nothing inside standing for it, and a node whose parent is not a subnet. A `subnet_output`'s own input is optional: an empty one is reported by the outer consumer. Compile flattens subnets before rewrite passes. `collapseIntoSubnetCommands` / `extractSubnetCommands` plan collapse and extract as transactions. Navigation and editing: editor, "Subnet navigation" and "Subnet editing" below.
- **Dots** ([ADR 0015](adr/0015-dots-boxes-notes-and-scene-file.md)). `core::dot::v1` is a 1 → 1 node typed `*` whose output fans out to any number of wires; its input is optional; it is in `coreNodeTypes`. No display or bypass flag: `flag/set` on a dot and `node/create` of a dot with a flag are refused (`flag-on-dot`), and loading drops a dot's flags. Display never lands on a dot: the first node rule and the successor rule skip dots (the successor looks up through dots to the node feeding them, else takes the first sibling that is not a dot), so a network holding only dots has no display node. `validate` looks through it like a bypassed node (`effectiveSource` and `sourceThroughSubnets` follow dots): a type mismatch lands on the consumer, and an empty dot input is an `empty-input` on each consumer, never a problem on the dot. Compile removes dots in `flattenSubnets`, before rewrite passes, so fusion folds across a dot; a dot target compiles what feeds it.

## editor

Network view, DOM Parameter panel generated from parm templates, Tab menu, keymap as config (Houdini-like defaults), and a viewer slot driven by the display flag. Talks to core **only through commands and events**.

### Stage 1 editor and playground

Layout follows Houdini: network view on the left, Parameter panel for the selected node on the right, and (in the playground) the compiled ffmpeg command, `validate` problems and the graph JSON below. Prototype: branch `prototype/playground-stage1`.

- **`packages/editor`** owns the network view, the Parameter panel and the Tab menu; none of them know about ffmpeg.
- **`playground`** composes the editor with the ffmpeg adapter and shows the command (`compile` + `formatCommand`), problems and JSON. It never runs ffmpeg.
- **Network view (stage 1)**: nodes as boxes with the bypass flag on the left edge and display on the right; wires flow top to bottom from an output dot to an input dot; problem nodes and empty required inputs are marked red; drag a node to move it; drag from an output to an input (or onto a node's body: its first empty input) to wire; pick a wire up by its input end to re-wire or drop it to disconnect; click a wire and press Delete to disconnect; Delete removes the selected node; Cmd+Z / Cmd+Shift+Z undo and redo.
- **Multi-inputs** ([ADR 0008](adr/0008-multi-inputs.md)): drawn as a wide bar right of the fixed inputs (Houdini's Merge) with one wire end per wire, in order, and a free slot after them. Dropping a wire on the bar, or on the body of a node whose fixed inputs are all taken, appends; dropping on a wire end replaces that wire; picking a wire up by its end removes it and the list compacts. The Parameter panel's Inputs section lists the wires in order with up/down controls that dispatch `wire/reorder`. A selected multi-input wire follows reorders and compaction.
- **Tab menu**: opens at the cursor with a search field. Rows show the type's label with its short name dimmed, and the description on hover. Search ranks: a label, short name or alias starting with the query; then the query as starts of the label's words in order (`ctp`, `copy po`, `awra`); then contains; then the full reference; then fuzzy in-order characters (ADR 0017). The new node lands under the cursor and is wired to the selected node, in one transaction (one undo entry). The wire goes into the first fixed input accepting the selected node's output type, else onto the multi-input when that accepts it. With a node selected, it lists only types with an input (fixed or multi) accepting that node's output-0 type; a "Show all types" checkbox lifts the filter. With a wire selected, the new node is inserted into it (see "Editor gestures").
- **Layout data**: node positions are editor state keyed by path, outside the graph (ADR 0003). They follow `node:renamed` (rename and reparent) and survive delete so undo restores them.
- **Rendering** ([ADR 0007](adr/0007-svg-network-view-behind-a-scene.md)): a pure `scene({ graph, types, layout, view, selection, problems, wireDraft? }) → scene` function computes node boxes, wire curves, the wire being dragged and hit regions (`types` gives port counts; `problems` from `validate` mark nodes, ports and wires red); a thin SVG drawer renders the scene. Swapping in Canvas2D or WebGL later replaces only the drawer.
- **Gestures**: pure functions turn a pointer or key event, the current scene's hit regions and the editor's gesture state (selection + drag) into new state, new layout and at most one transaction (`pointerDown` / `pointerMove` / `pointerUp`, `keyAction`); the network view only wires DOM events to them and dispatches the transaction. Moving a node changes layout only and dispatches nothing; it is undone through the editor history (stage 2).
- **Pan and zoom**: pan by dragging empty space with the middle button or with Space held; zoom with the wheel towards the cursor; **H** frames the whole network. The view is one translate + scale applied to the scene.
- **Auto-layout**: nodes without a position (a graph written by an agent, lost layout) are placed automatically: layered top to bottom in topological order.
- **Persistence (playground)**: the session is one scene file `{ graph, editor }` (ADR 0015; see "Scene file" below) kept in `localStorage` under one key and restored on reload; a session stored before the scene file (the graph and the version 1/2 editor state under two keys) still restores, its editor state migrated. Save downloads the scene file (`scene.json`); Load accepts a scene file or a bare graph (auto-laid out). A scene whose editor section cannot be read opens its graph laid out afresh and says why.
- **Not in stage 1**: drop-onto-wire insert, cut gesture, shake to disconnect, network boxes, sticky notes, dots, multi-select. Drop-onto-wire, cut, shake, one-stroke wiring, a context menu and the keymap table are settled in the map "Editor gestures" (#76), not in stage 2; see "Editor gestures" for which are built.

### Selection (stage 2)

Settled in the map ticket "Multi-select model" (#63); Houdini is the model.
- **Shape.** A set of nodes plus one *current node* (the last clicked, always in the set), or a single wire; selecting a wire clears the nodes and vice versa. Selection is editor state, scoped to the current network: changing network clears it, except that **U** selects the subnet just left. It follows renames and deletes; undo and redo do not restore it.
- **Gestures.** Click selects one node; Shift+click adds; Cmd+click removes; click on empty space clears. Left-drag on empty space draws a box that takes every node it touches (Shift adds, Cmd removes); the box never takes wires. Cmd+A selects every node of the current network.
- **Acting on it.** Dragging any selected node moves the set (one history entry). Delete removes the set in one transaction; when the set is one unbroken chain with one wire in at the top and one consumer at the bottom, the editor reconnects that source to the consumer in the same transaction (one node in the middle of a chain is the same case). Otherwise the wires are just removed.
- **Copy and paste.** Cmd+C / Cmd+X / Cmd+V and Alt+drag (duplicate). The clipboard holds a fragment in format v1 JSON with paths relative to the network, plus positions, on the system clipboard: selected nodes with parms and flags, subnets with their contents, and only the wires between selected nodes. Paste goes into the current network under the cursor as one transaction of ordinary commands (names suffixed when taken) and selects what it pasted.
  - **Fragment** (clipboard text): a format v1 document whose root `/` stands for the network copied from, plus one extra key `positions` (any format v1 loader reads it as a graph and ignores that key). Positions of the top-level nodes are shifted so their bounding box starts at 0,0; positions inside copied subnets are kept as they were. `positions` may be missing or partial (a fragment written by an agent); nodes without one are auto-laid out.
    ```json
    { "format": "lovely-nodes", "version": 1,
      "nodes": { "/a": { "type": "test::source::v1", "parms": {} },
                 "/sub1": { "type": "core::subnet::v1", "parms": { "inputs": 4, "outputs": 1 } },
                 "/sub1/f": { "type": "test::filter::v1", "parms": {}, "flags": { "display": true } } },
      "wires": [ { "from": { "node": "/a", "output": 0 }, "to": { "node": "/sub1", "input": 0 } } ],
      "positions": { "/a": { "x": 0, "y": 0 }, "/sub1": { "x": 0, "y": 80 }, "/sub1/f": { "x": 20, "y": 30 } } }
    ```
  - **Pure pieces** in `editor`: `copyFragment(graph, layout, network, paths)`, `fragmentText`, `parseFragment(text, types)` (null for anything `loadGraph` rejects or a document without nodes: the paste does nothing), `pasteFragment({ graph, types, fragment, network, layout, corner })` → `{ transaction, paths, layout, selection }` or null when core would refuse it. The transaction is every `node/create` (parents before children) then every `wire/connect` (by input, so multi-inputs keep their order). Top-level names are suffixed up front as core would (`blur1` taken → `blur2`) and wires use the new names; names inside a pasted subnet are kept. The pasted top-level nodes are selected, the last one current.
  - **Display**: pasted top-level nodes lose their display flag unless the target network is empty, so a paste never takes display from the nodes already there; inside pasted subnets it is kept.
  - **Tolerance**: nodes of a type the registry lacks are left out with their subtree and wires; parms the type does not declare (or of the wrong kind) and wires to ports a node lacks are dropped.
  - **Keys and clipboard**: Cmd+C copies the selected nodes; Cmd+X copies them and deletes them as Delete does (one entry); Cmd+V pastes, centred on the cursor, as one entry. The text goes through `navigator.clipboard`, falling back to an in-memory buffer when it is missing or refuses (`createClipboardIO`).
  - **Alt+drag** on a node duplicates the selection (or only that node when it is not selected) onto the originals and drags the copy (`duplicateDrag`); the create and the move are one history entry.
- **Current node.** The Parameter panel shows the current node only, with a note "N more selected"; the Tab menu wires to it. Collapse into a subnet and a network box around the selection take the whole set (their own map tickets).

### History (stage 2)

- One history for graph and layout, owned by the editor ([ADR 0013](adr/0013-history-lives-in-the-editor.md)). An entry holds a graph inverse, a layout change and/or a boxes-and-notes change (snapshots before and after); Cmd+Z undoes the latest entry as one step and Cmd+Shift+Z redoes it. Moving nodes is an entry; deleting nodes is one entry that also restores their positions.
- **Merged entries** (map ticket "Merge rapid edits into one undo entry", #66): a continuous gesture opens an entry with a key (e.g. `parm:/eq1/contrast`); every step of the gesture joins it and releasing closes it, so undo returns to the value before the gesture. A cancelled gesture calls `discard` instead of closing: the history takes back the steps the entry made and drops it, so nothing is left to undo (listeners get a `discard` change carrying the positions and boxes to put back). Sliders and the ladder (built, #142; see "Ladder on number parms" under "Editor gestures") use this mechanism; arrow-key nudges will too.
- **Sliders**: float and int parms get a slider beside the field. The editor option `parmUpdate: "live" | "release"` (default `"live"`, like Houdini's Auto Update / On Mouse Up) decides whether each step dispatches a `parm/set` or only the release does; either way the gesture is one entry. The playground has a toggle for it. Text fields dispatch on Enter or blur, as before. The slider range is the parm template's optional `range: [min, max]` (a soft range: typed values outside it stay valid; node types only, so the graph JSON is unchanged); without one it is 0–1 for a float (0–10 for an int) when the default lies there, otherwise 0 to twice the default, and it always grows to take in the current value.

### Subnet navigation (stage 2)

Settled in the map ticket "Subnet navigation UX" (#62) by a prototype: variant A of branch `prototype/subnet-navigation`, the Houdini model.
- **One network at a time.** The network view shows the *current network*, a path held in editor state (`/` at start). Scene, gestures, selection and the Tab menu all work on that network only.
- **In and out.** Double-click or **I** on a subnet makes it the current network; **U** (or the ↑ button) goes to the parent and selects the subnet just left. A path bar above the view (`/ › grade › flips`) jumps to any ancestor with one click.
- **View per network.** Translate/scale is kept per network path and restored on return; a network seen for the first time is framed as with **H**. The current network and the per-network views persist with the rest of the editor state.
- **Tab menu** creates nodes in the current network; it offers `subnet_input` and `subnet_output` only inside a subnet (ADR 0012).
- **Parameter panel** shows the selected node of the current network; for a subnet it also lists what feeds each of its inputs. Under the node name: the type's label and reference, then its description; a parm with `help` shows it as the label's tooltip (ADR 0017).
- **Boundary drawing.** Outside, a subnet node shows its input dots numbered from 1, unwired ones dimmed. Inside, a `subnet_input` node is labelled with its input number and the outer source feeding it (`input 1 ← file1`).
- Not chosen: columns (each path level side by side). Kept as a later idea: inline expand (variant C), a subnet opened in place as a frame on the parent canvas; see "Later".

### Network boxes, sticky notes, dots (stage 2)

Settled in the map ticket "Network boxes, sticky notes and dots" (#65); ADR 0015.
- **Network box** (editor data, per network): rectangle, title, colour, collapsed flag; membership node → box, one box per node, no nesting yet. Shift+O boxes the selection. Dropping a node inside a box adds it and grows the box; dragging it out removes it; dragging the box moves its nodes. Collapsed, the box is a titled bar, its nodes hidden and their wires drawn to its edge. Deleting a box keeps its nodes.
- **Sticky note** (editor data, per network): rectangle, plain text, colour; collapses to its first line; may belong to a box, moving and hiding with it.
- **Dot**: a core node (see core "Dots"), drawn as a small circle without name or flags, centred where a node box would sit (its input on top, its output below; no flag hit regions); the Tab menu lists it as `dot` once `coreNodeTypes` are registered, as the playground does. Plugging a new source into a dot rewires everything after it in one transaction, because the wires really start at the dot.
- Every change to boxes and notes is one entry in the editor history. A transaction that drops memberships (deleting or reparenting a member) records the boxes and notes from before it, so undo restores them.
- **Gestures**: a drag on a box's title bar or body moves the box (not a selection box); the title-bar triangle collapses, the swatch cycles the colour, the corner handle resizes. A press selects the box or note in place of nodes; Delete removes it. Shift+P puts a note at the pointer. Double-click a box title or a note to edit it in place.
- **Scene file**: `{ graph, editor }`; `graph` is format v1 JSON exactly as `saveGraph` writes it; `editor` carries its own `version`, positions, boxes, notes and per-network views:
  ```json
  { "graph": { "format": "lovely-nodes", "version": 1, "nodes": { … }, "wires": [ … ] },
    "editor": { "version": 3, "network": "/sub1",
                "views": { "/": { "x": 0, "y": 0, "scale": 1 } },
                "positions": { "/src1": { "x": 0, "y": 0 } },
                "boxes": { "/": { "boxes": { "box1": { "rect": { … }, "title": "…", "colour": "#3f6690", "collapsed": false } },
                                  "notes": { "note1": { "rect": { … }, "text": "…", "colour": "#e9d870", "collapsed": false, "box": null } },
                                  "members": { "/src1": "box1" } } } } }
  ```
  - **Pure pieces** in `editor`: `EditorData = { layout, boxes, navigation }`; `saveEditorSection(data, graph)` / `parseEditorSection(unknown) → { ok, data } | { ok: false, error }`; `saveSceneFile(graph, data)` / `loadSceneFile(unknown | text, types)`; `fitEditorData(data, graph)` drops entries for nodes and networks not in the graph and moves a missing current network up to its nearest ancestor (save and load both apply it).
  - **Editor section versions**, independent of core's format version: 1 and 2 were the playground's stored editor state (one view; then current network + per-network views), 3 adds boxes and notes. `EDITOR_SECTION_MIGRATIONS` is the hook: a chain of pure `migrateNtoN+1` functions run before reading, as core does for its format. Save always writes the latest.
  - **Load** takes a scene file (an object with `graph` and no `format` key) or a bare format v1 graph, which gets empty editor data and is auto-laid out, as is a scene without `editor`. Results: `ok`; `failed: "graph"` with core's load errors (nothing loaded); `failed: "editor"` (missing, invalid or newer `version`, or not an object) which still carries the graph and empty editor data, so the caller can open the graph laid out afresh and report the error. Inside a readable section, broken entries are dropped, never fatal: a broken position is auto-laid out, a broken view framed, a broken box or note left out, a membership or note box naming a missing box cleared.

### Subnet editing (stage 2)

Settled in the map ticket "Subnet commands and undo" (#61); ADR 0014.
- **Collapse**: Shift+C collapses the selection into a subnet (one transaction from `collapseIntoSubnetCommands`). The moved nodes keep their relative layout inside; the subnet lands at their centre and becomes the selection.
- **Extract**: an "Extract contents" button in a subnet's Parameter panel runs `extractSubnetCommands`; the children land where the subnet was, keeping their relative layout, and become the selection. It is also in the subnet's context menu; it has no key (see "Editor gestures").
- **New subnet** from the Tab menu: one transaction creates the subnet with 4 `subnet_input` nodes (1–4) in a row at the top and one `subnet_output` at the bottom.
- **Undo inside a subnet** stays in the current network, as Houdini does; if that network no longer exists (undoing a collapse), the view goes up to the nearest existing ancestor. An undo or redo that changed another network shows a short note naming it ("Undo: delete hflip1 in /"): `historyNote` derives it from the entry's commands and moved positions, and shows it when none of them is in the network the view shows after the step. Planner refusals (collapse of a loop, of a boundary node) show the same kind of transient note.

### Editor gestures (map "Editor gestures", #76)

The map is complete. Built so far: the keymap (#129); drop a node onto a wire, Tab on a selected wire and the Alt+click dot (#130); the knife (#132); the context menu (#134); shake a node out of a chain (#131); the wire stroke (#133); the ladder on number parms (#142). The rest is planned, not built yet. Each gesture is one transaction of catalog commands, or a layout-only entry, in the editor history (ADR 0013).

**Drop a node onto a wire** (map ticket #77)
- **Qualifies:** dragging exactly one node that has no wires at all and has at least one input and one output. A dot, a subnet and a Merge-like node qualify; a source or an `ffmpeg::output` doesn't. A multi-selection drag, and an Alt+drag duplicate, only move.
- **Target:** the wire under the pointer, with the same hit tolerance as clicking a wire; when several are under it, the nearest. While dragging, the target is drawn thicker in the accent colour, or in the problem colour when no input accepts its type. While Shift is held, nothing is highlighted and releasing does not insert.
- **Port choice:**
  - **Input:** the wire's upper part goes into the first fixed input that accepts the wire's source type, else into the multi-input if it accepts it (the Tab-menu rule). When nothing accepts it, it still goes into input 0 and `validate` reports the mismatch (ADR 0004). The source type is looked up through dots and subnet boundaries, as `validate` does; when that leads nowhere (an empty dot) the type is unknown and input 0 takes it, highlighted as accepted.
  - **Output:** the lower part leaves from the first output whose type the consumer's input accepts, else from output 0.
- **Transaction:** one history entry holding the layout move, `wire/connect` source → node, and `wire/connect` node → consumer. The second connect replaces the old wire at the same input, so a multi-input keeps its order.
- **Tab on a selected wire:**
  - **Menu:** lists only types that have at least one output and an input accepting the wire's source type. "Show all types" lifts only the type filter; types without an input or without an output are never offered while a wire is selected.
  - **Result:** the new node lands under the cursor, is inserted by the same port rules, and becomes the selection. The transaction is `node/create` followed by the same two connects.
- Neighbouring nodes are never moved to make room. No new core commands.
- **Pure pieces** in `editor`: `chooseInput` / `chooseOutput` / `wireSourceType` (`port-choice.ts`) hold the port rule, shared by the Tab menu's wire to the current node, this gesture and later gestures (one-stroke wiring, shake); `insertIntoWire({ graph, types, wire, path, ports })` plans the two connects; `canDropOntoWire`, `dropOntoWireTarget` and `dropOntoWireCommands` are the drag's steps (`wireUnder` finds the nearest wire under the pointer). A node drag carries `insertable` and the current `insert` target; the scene draws that wire with `insert: "accepted" | "mismatch"`. `pointerMove` and `pointerUp` read Shift from the pointer event; the view dispatches the connects with the move as one entry.

**Cut wires with a stroke** (map ticket #78)
- **Trigger:** hold the knife key (default Y, as in Houdini) and left-drag. While the key is held the knife takes precedence over box select and over dragging nodes and wires, so the stroke may start anywhere.
- **Stroke:** a free-hand polyline following the pointer. Every wire it has crossed so far is drawn dashed in the problem colour. Releasing the mouse disconnects exactly those wires. Esc, or letting go of the key before the mouse, cancels. A click without movement cuts nothing.
- **Transaction:** one history entry of `wire/disconnect` commands. Several wires into one multi-input are disconnected highest input first (ADR 0008), so indices stay valid and undo restores the order.
- **Edge cases:** a wire drawn to a collapsed network box's bar can be cut. A cut selected wire clears the selection.
- **Built (#132):** `stroke-crossing.ts` is the pure polyline-versus-wire-curve test, shared with the wire stroke: a wire is tested as the polyline `sampleWire` gives (the one a click hit-tests), touching counts as crossing, and a zero-length step crosses nothing. `knife.ts` holds the gesture: `pointerDown` with `hold === "knife"` starts a `knife` drag (stroke points, input ends crossed so far) before any hit test; each move tests only the new segment against the scene's wires; `pointerUp` cuts only while the key is still held, through `cutCommands` (per node, highest input first). The scene takes `knife` and marks crossed wires `cut` (drawn dashed in the problem colour) and returns the stroke as a polyline. The network view cancels the stroke when the knife key comes up, or the window loses focus, before the button.

**Shake a node out of a chain** (map ticket #79)
- **Detection:** while dragging, 3 direction reversals on the horizontal or vertical axis, each at least 20 screen px, all within 600 ms. These are defaults of the editor option `shake: { reversals, minPx, windowMs }`.
- **Effect:** the dragged node, or the whole dragged set, comes loose. Wires inside the set stay; wires to the outside are disconnected. When the node or set is one unbroken chain with one wire in at the top and one consumer at the bottom, the source is reconnected to the consumer, as Delete does it. A node without wires ignores the shake.
- **Transaction:** the shake is previewed while dragging. On release, the disconnects, the heal and the move are one history entry, and so is a drop onto a wire that follows the shake. Esc cancels all of it.
- **Pure pieces** in `editor` (built, #131): `shake.ts` is the detector, `trackShake(tracker, { x, y, time }, options)` fed one screen-pixel sample at a time (`detectShake` runs it over a list). A reversal counts once the pointer has gone back `minPx` from the far end of a stroke that was itself at least `minPx` long; the reversals must have turned within `windowMs` of the sample that completes the last one. `chainBridge` (`chain-bridge.ts`) is the heal, shared with Delete; `shakeLooseCommands(graph, paths)` plans the bridge connect (replacing the chain's wire into the consumer) then the other outside wires' disconnects, highest input first per node, or null for a set with no outside wires. A node drag carries the detector state (`shake`, absent for an Alt+drag duplicate, which never shakes) and, once shaken, `loose`: the commands and the graph after them. `pointerMove` takes the event time; the view draws `graphWhileDragging` and gestures after the shake (the insert target) read that graph. A single node shaken loose becomes `insertable` when `canDropOntoWire` says so. `pointerUp` puts the loose commands before the drop's connects; the view dispatches them with the move as one entry. The editor option `shake` takes a partial `ShakeOptions` over `DEFAULT_SHAKE`.

**Reordering multi-input wires** (map ticket #80): there is no drag gesture for it. Reorder stays with the Parameter panel's up/down controls; a wire end on the bar keeps its pick-up/rewire/disconnect behaviour.

**Wire many nodes in one stroke** (map ticket #81)
- **Trigger:** hold the wire-stroke key (default J, as in Houdini) and drag a free-hand stroke. A node is visited when the stroke crosses its box; revisits are ignored, so the gesture cannot close a loop.
- **Wiring in visit order:** each node with inputs receives the output of the node visited before it. Nodes without inputs accumulate, and the next node with inputs takes all of them: onto its multi-input in visit order, or one per free fixed input that accepts the type. Accumulated sources left over after that stay unconnected.
- **Port choice:** the input is a free fixed input accepting the type, else the multi-input (appended), else an occupied input replaced by the Tab-menu rule; when no input accepts the type, input 0 (ADR 0004); on a node with only a multi-input (a Merge) such a wire is appended rather than replacing its first wire. The output is the first output whose type that input accepts, else output 0.
- **Feedback and transaction:** visited nodes are highlighted and the wires to be made are drawn dashed. Esc, or letting go of the key before the mouse, cancels. Release makes one history entry of `wire/connect` commands.
- **Built (#133):** `stroke-crossing.ts` adds the stroke-versus-node-box test (`segmentEntersRect`, `strokeCrossesRect`: edges count, a segment starting inside enters at once, a zero-length step crosses nothing). `port-choice.ts` adds `chooseFreeInput(ports, type, occupancy)`, the input rule above over the inputs already taken; on a node with only a multi-input a mismatched type is appended there rather than replacing its first wire. `wire-stroke-plan.ts` holds the pure planner `planWireStroke({ graph, types, visited }) → wires`: sources accumulated before a node with inputs are used up by it, so a node with inputs that follows another takes only that one; only the first source into a node may replace a wire it has, so later ones never undo an earlier wire of the same stroke and stay unconnected when no input is free; the type is that of the source's output 0 as `wireSourceType` sees it, on the graph with the stroke's earlier wires made (a dot wired earlier passes its type on); a wire that would close a loop through existing wires is left out. `wire-stroke.ts` holds the gesture: `pointerDown` with `hold === "wireStroke"` starts a `wireStroke` drag (stroke, visited paths, planned wires) before any hit test; each move tests only the new segment against the scene's node boxes and adds the nodes it reaches in the order it reaches them, then replans; `pointerUp` connects only while the key is still held. The scene takes `wireStroke` and returns the stroke polyline, the visited paths (drawn highlighted) and one curve per planned wire (dashed in the accent colour; a wire onto a multi-input ends at its free slot). Nodes hidden in a collapsed network box are not visited. The network view cancels the stroke when its key comes up, or the window loses focus, before the button.

**Context menu** (map ticket #82)
- **Right-click on a node** opens the editor's own menu in place of the browser's. Each item shows its key.
  - **Items:** Display and Bypass (not on a dot), Rename…, Copy, Cut, Duplicate, Delete, Collapse into subnet, Network box around selection. A subnet also gets Enter and Extract contents.
  - **Selection:** right-clicking an unselected node makes it the only selected node; right-clicking a selected node keeps the selection and makes that node current.
  - **What each item acts on:** set actions (clipboard, Delete, Collapse, Network box) act on the selection; node actions (flags, Rename, Enter, Extract) act on the node that was clicked.
  - **Behaviour:** an item runs the same transaction as its key. Unavailable items are greyed out. Esc or a click elsewhere closes the menu.
- **Right-click on empty space** opens the Tab menu at the click point.
- **Wires:** right-clicking a wire does nothing. **Alt+click on a wire** inserts a dot at the click point, in one history entry (`node/create` then two `wire/connect`), built as Tab on a selected wire would (`dotOnWire`); the dot becomes the selection.
- **Boxes and notes:** right-clicking them does nothing yet.
- **Extract contents** has no key.
- **Built (#134):** `context-menu.ts` is pure. `contextMenuPress(scene, selection, point)` reads the hit regions: a node's body, flags, ports or multi-input bar give the node menu with the selection rule applied (`contextMenuSelection`), empty space gives the Tab menu at that point, a wire, box or note gives nothing. `contextMenuItems({ graph, types, layout, path, selection, keymap })` lists the items with their key labels (`keyLabel`, so an override shows), enabled state and action. Copy, Cut, Delete, Collapse, Network box and Enter run their keymap action through the same path as the key; Display and Bypass dispatch the commands a click on the flag strip gives (Display is greyed on the node that holds it, and checked flags show a tick); Rename… opens the in-place text editor over the name and renames in one entry; Duplicate copies the selection and pastes it 30 px down and right in one entry (`duplicateSelection`); Extract contents runs `extractContents` on the clicked subnet. Collapse is greyed when the planner refuses the selection, and picking it anyway shows the same note as Shift+C. `context-menu-dom.ts` draws it like the Tab menu: arrows and Enter, Esc (or the `cancel` key) or a click elsewhere closes. The view suppresses the browser's menu over the whole svg. A right-click on empty space drops a selected wire before opening the Tab menu (the click is not on the wire), so the menu creates at the click instead of inserting into the wire; selected nodes stay. Right-clicks are ignored during a drag, a knife stroke or a pan.

**Ladder on number parms** (#142, built)
- **Trigger:** a middle-mouse press on a float or int parm field, or its slider, in the Parameter panel opens a vertical ladder at the pointer. There is no other trigger; menus, strings, toggles and read-only parms get none.
- **Rungs:** float `100, 10, 1, 0.1, 0.01, 0.001, 0.0001`; int `100, 10, 1`. The ladder opens with the rung `1` under the pointer.
- **Dragging:** moving up or down onto a rung selects it; every 10 screen px sideways adds (right) or subtracts (left) one step of it, counted from where the pointer entered that rung, so switching rungs keeps the value reached so far. The live value is shown beside the selected rung and in the field. A step adds or subtracts exactly the rung's step, never snapping to the rung (0.5 one step right on `1` is 1.5); the result is rounded only to clear floating-point noise, to the finer of the value's precision and the rung's (0.1 + 0.2 shows as 0.3); an int stays an integer. The soft `range` does not clamp.
- **End:** releasing the middle button commits and closes the ladder; Esc (fixed, not the keymap's `cancel`; the panel catches it before the network view), a pointer cancel or the window losing focus cancel it and put back the value from before the press, leaving no history entry.
- **Graph updates and history:** as for sliders, `parmUpdate` decides whether every changed value dispatches a `parm/set` (`"live"`) or only the release does (`"release"`); either way the gesture is one merged entry keyed `parm:<path>/<parm>`, and undo returns to the value before the press. No new core commands.
- **Pure pieces** in `editor`: `parm-ladder.ts` is the model, in screen px: `openLadder(kind, value, point)`, `rungAt(ladder, y)` (rungs `LADDER_RUNG_HEIGHT` px tall around the press point, clamped to the ends), `moveLadder(ladder, point)` and `stepValue(from, steps, step, kind)` (the noise rounding, with `valueDecimals`). `startParmLadderDrag` (`parm-ladder-drag.ts`) feeds it into a slider drag (`startParmSliderDrag`), whose `cancel` calls the history's `discard`. `parm-ladder-dom.ts` draws the overlay on `document.body` (styled with the Parameter panel's stylesheet); the panel wires the pointer and Esc.

**Keymap** (map ticket #83)
- **Configurable keys:** the editor option `keymap` maps action names to key combos and partly overrides the defaults below. `Mod` is Cmd on macOS and Ctrl elsewhere. Pointer gestures and their modifiers are fixed and cannot be configured. Keys are ignored while the Tab menu or an in-place text editor has focus. Auto-repeat is ignored for the hold keys.
- **Built (#129):** `keymap.ts` is pure: `parseCombo` reads `"Mod+Shift+Z"` (case-insensitive; modifiers `Mod`, `Cmd`/`Meta`, `Ctrl`, `Alt`/`Option`, `Shift`; key aliases such as `Esc`, `Space`), `resolveKeymap(keymap, platform)` fills in `DEFAULT_KEYMAP` and throws on an unknown action or an unreadable combo, `matchKey(press, keymap, textFocused)` returns the action of the first binding whose key and exact modifiers match. A given action replaces all its defaults (an empty list unbinds it). A letter or digit combo also matches by physical key (`KeyboardEvent.code`) when the typed key is not a Latin letter or digit (another layout, an Alt symbol). Mod is strict: on macOS Ctrl+Z is not undo. `keyAction` and `boxNoteKeyAction` take the matched action, not the raw key. The gesture state's `hold` names the hold key that is down (set on keydown, cleared on its keyup or window blur); the knife and the wire stroke read it. `cancel` during a pointer gesture runs `cancelDrag`, as a pointer cancel does: moved nodes, boxes and notes go back, a box select restores the selection before it, a wire drag is dropped; nothing is recorded. An Alt+drag duplicate is undone too.

| Action (`keymap`) | Default | Does |
|---|---|---|
| `undo` / `redo` | Mod+Z / Mod+Shift+Z | undo / redo |
| `selectAll` | Mod+A | select every node of the current network |
| `copy` / `cut` / `paste` | Mod+C / Mod+X / Mod+V | clipboard |
| `delete` | Delete, Backspace | delete the selection (heals a chain), or the selected wire, box or note |
| `tabMenu` | Tab | node creation menu |
| `enter` / `up` | I / U | enter the current subnet / go up |
| `frame` | H | frame the network |
| `collapse` | Shift+C | collapse the selection into a subnet |
| `networkBox` | Shift+O | network box around the selection |
| `stickyNote` | Shift+P | sticky note at the pointer |
| `knife` (hold) | Y | cut wires with a stroke |
| `wireStroke` (hold) | J | wire many nodes in one stroke |
| `cancel` | Esc | cancel the current gesture, or close a menu |

- **Fixed pointer gestures:**

| Gesture | Does |
|---|---|
| left-drag a node | move it (with the selection); dropped on a wire, insert it |
| hold Shift while dragging | suppress drop-onto-wire |
| shake while dragging | shake the node or set out of its chain |
| Alt+drag a node | duplicate |
| left-drag empty space | box select (Shift adds, Cmd removes) |
| click / Shift+click / Cmd+click | select / add / remove |
| double-click a subnet / box title / note | enter / edit the text |
| Alt+click a wire | insert a dot |
| right-click | node context menu; on empty space, the Tab menu |
| middle-drag, Space+left-drag / wheel | pan / zoom |
| middle-drag a number parm (Parameter panel) | ladder: up/down picks the step, sideways changes the value |

## adapters

Own all domain knowledge: node types, port types, compile/evaluate strategy, rewrite rules.
1. **ffmpeg** (built first): compiles a graph into an ffmpeg `-filter_complex` command. Compiling is pure and browser-safe; ffmpeg itself runs only in the adapter's local integration tests (Node `child_process`), never in the playground. Sources are `lavfi` generators (a generator node type such as `ffmpeg::testsrc::v1`); a file `input` node only compiles to `-i <file>`. Rationale: [ADR 0006](adr/0006-ffmpeg-runs-only-in-local-tests.md).
2. **build123d** (later, but core is designed for it from day one): evaluates node by node in a Python backend with caching; the display flag shows the node's shape in a 3D viewer.

### ffmpeg compile

- **Documentation**: every ffmpeg type has a `label`, a `description` and `help` on every parm; [docs/nodes/ffmpeg.md](nodes/ffmpeg.md) is generated from them and a file-snapshot test keeps it current (ADR 0017).
- **Node types**: `ffmpeg::testsrc::v1` (0 → 1 video; emits the `testsrc2` filter; `size` "320x240", `rate` 25, `duration` 1), `ffmpeg::input::v1` (0 → 2: output 0 video, output 1 audio; `file`), `ffmpeg::transpose::v1` (`dir` menu: `clock`, `cclock`, `clock_flip`, `cclock_flip`), `ffmpeg::hflip::v1`, `ffmpeg::vflip::v1` (1 → 1 video each), `ffmpeg::output::v1` (2 → 0: input 0 video, input 1 audio, both optional; `file`, writes the result). `ffmpeg::output` is a file writer, unrelated to the subnet Output node core will have later; a graph may hold several, and a compile targets one.
- **Audio nodes (stage 2)** ([ADR 0009](adr/0009-ffmpeg-audio-streams.md)):
  - `ffmpeg::sine::v1` (0 → 1 audio; the audio test source, a `sine` filter inside `-filter_complex`): `frequency` 440, `duration` 1, `sample_rate` 44100.
  - `ffmpeg::volume::v1` (1 audio → 1 audio): `volume` expr "0.5".
- **Multi-input nodes (stage 2)** ([ADR 0008](adr/0008-multi-inputs.md)): no fixed inputs, one multi-input with `min` 1. N is the number of multi-input wires that receive a stream (a wire fed nothing through a bypass is left out); their streams are emitted in multi-input order. Bypass forwards input 0 as usual.
  - `ffmpeg::amix::v1` (audio multi-input → 1 audio): emits `amix=inputs=N:duration=…:normalize=0|1`; `duration` menu `longest` (default), `shortest`, `first`; `normalize` toggle, on.
  - `ffmpeg::concat::v1` (video multi-input → 1 video): emits `concat=n=N:v=1:a=0`, the clips one after another.
  - `ffmpeg::aconcat::v1` (audio multi-input → 1 audio): emits `concat=n=N:v=0:a=1`. A separate type per stream kind, as `split`/`asplit`.
- **Video nodes (stage 2)**, 1 video → 1 video unless noted, every input required. Parms marked "expr" are strings passed to ffmpeg as expressions. Defaults give a visible change on the default `testsrc`.
  - `ffmpeg::scale::v1`: `w` expr "iw/2", `h` expr "-2" (keeps the aspect ratio, even).
  - `ffmpeg::crop::v1`: `w` expr "iw/2", `h` expr "ih/2", `x` expr "(iw-ow)/2", `y` expr "(ih-oh)/2" (the centre).
  - `ffmpeg::trim::v1`: `start` 0, `duration` 0.5 (seconds); emits `trim=…,setpts=PTS-STARTPTS` so downstream starts at 0.
  - `ffmpeg::fps::v1`: `fps` 10.
  - `ffmpeg::overlay::v1` (2 video → 1: input 0 "Main", input 1 "Overlay"): `x`, `y` expr "10".
  - `ffmpeg::drawtext::v1`: `text` "lovely-nodes", `x`, `y` expr "10", `fontsize` 24, `fontcolor` "white". The text is drawn literally (`%` and `\` are escaped for drawtext's expansion); the font is fontconfig's default.
- **Escaping**: every option value is escaped for the filter's `k=v:k=v` list and then for the filtergraph (`\ ' :`, then `\ ' [ ] , ;`, plus whitespace at either end), so an expression such as `min(iw,320)` stays one value.
- **Emit table**: node types stay data; the adapter keeps a separate table `type → emit(parms, { multiInputs })` producing the node's filter chain as `{ name, options }[]` (one generic `name=k=v:k=v` emitter plus special cases; `multiInputs` is the stream count reaching a multi-input, 0 otherwise). A type with no emitter is a compile problem on that node.
- **API**: `compile(graph, types, { target?, sink? }) → { ok: true, args: string[], sourceMap, warnings } | { ok: false, problems }`, pure and browser-safe. `formatCommand(args)` gives a shell-quoted string for the playground and golden tests. `createCompiler(emitters, passes, { streamRules?, checks?, sequential?, generators? })` builds other configurations.
- **Pipeline**: pick the target (default: the display node of the root network) → take the target and everything upstream, across subnet boundaries (only the inside feeding a subnet output that is read, plus the enclosing subnets) → `validate` that subgraph (problems elsewhere don't block; it looks through boundaries itself) → flatten subnets with core's `flattenSubnets` and remove dots (ADR 0012, 0015): every wire is re-sourced through the boundaries, subnets and their `subnet_input`/`subnet_output` nodes are dropped, nested nodes keep their paths; a subnet target compiles what feeds its output 1 → rewrite passes (repeated until a round changes nothing; origins of new nodes feed the source map, ADR 0011) → infer stream properties → checks (their problems fail the compile) → separate the segments of sequential consumers → emit.
- **Stream properties** ([ADR 0010](adr/0010-ffmpeg-stream-inference-and-diagnostics.md)): a pure inference gives each video output 0 `{ w, h, sar, fps, duration }`, every field optional (missing = unknown), from a rule per node type; `scale` and `crop` sizes go through a tiny evaluator for `iw ih ow oh …`, `+ - * /` and parentheses, anything else is unknown. Unknown values never produce a problem.
- **Checks**: `concat` segments with known, differing size, SAR or fps are a `stream-mismatch` problem naming both segments' nodes (`concat1: input 2 (crop1) is 160x120, input 0 (hflip2) is 320x240`).
- **Sequential consumers** (`concat`, `aconcat`): segments sharing an upstream part whose sources are all generators (`testsrc`, `sine`) each get their own copy of it (`testsrc1_c1`), so ffmpeg never buffers a waiting segment behind `split`. A shared file `input` keeps the `split` and adds a non-blocking `split-buffering` warning (consumer, inputs, file, and a memory estimate when size, fps and duration are known). The playground lists warnings in the Problems panel.
- **Diagnostics**: every filter is emitted with an instance name from its node (`crop@crop1`, `setpts@trim1_setpts`, `split@testsrc1_split`), so ffmpeg's log names nodes; a node inside a subnet is named by its path with `.` between levels (`/grade/crop1` → `crop@grade.crop1`, labels `grade.crop1_o0`), which no node name contains, and messages name it by its path. `sourceMap` maps each instance to its node (a copy to its original; a node a rewrite pass created also lists the user nodes it replaces in `origins`) and each input pad to the node input it stands for, the output feeding it and its inferred stream. `explainFfmpegError(stderr, compileResult)` rewrites ffmpeg's log in graph terms (`concat1, input 2 (crop1): size 160x120 ≠ 320x240`), passing unrecognised lines through; it is pure and never runs ffmpeg.
- **Output**: if the target is an `ffmpeg::output`, each of its wired inputs gets its own `-map`, video then audio, and the result goes to its `file`; at least one input must be wired (else the compile problem `nothing-to-compile`). Any other target sends its output 0 to `sink` (default `-f null -`; tests pass `-f md5 -`) with one `-map`, so a display flag on an audio node compiles that audio only. A bypassed `ffmpeg::output` target means "don't write": every wired input is still mapped, and the result goes to `sink`.
- **Sources**: `testsrc` and `sine` become source filters inside `-filter_complex` (no `-i`); `input` becomes one `-i <file>` whichever of its outputs are wired, its video referenced as `[N:v]` and its audio as `[N:a]`.
- **Bypass**: a bypassed node forwards its input 0, even when that is empty; a node whose required input ends up empty gets the problem (Houdini behaviour).
- **Adapter internals (free to change; only golden strings depend on them)**: labels are `<node>_o<output>`, split branches `<node>_o<output>_s<branch>`; fan-out of one output to N inputs inserts `split=N` / `asplit=N` by port type, branches assigned to consumers in path order; `-map`s follow the result streams in order (video before audio). Labels and instance names are deterministic: the same graph compiles to identical args.

### Reference case: transform fusion (ffmpeg)

`transpose`, `hflip`, `vflip` form the dihedral group D4 (see `CONTEXT.md`): any chain collapses to one of 8 states, each expressible as 0–2 filters. The pass multiplies 2×2 matrices along the chain and emits the minimal filter. Settled in the stage 2 map ticket "Transform fusion rules (ffmpeg)" (#58), with the encoding table from "Minimal ffmpeg encoding of the 8 D4 states" (#59, branch `research/d4-minimal-encoding`).
- **Foldable**: `hflip`, `vflip`, and `transpose` without `passthrough`. A bypassed node inside a chain folds as the identity.
- **Barriers**: every other node (`scale` and `crop` included: transforms are never moved past them), any output with more than one consumer, and `transpose` with `passthrough` (whether it rotates depends on the input's aspect).
- **Replacement**: the row of the 8-state table, with symbolic `dir` names: identity → no node (wires rejoined), `hflip`, `vflip`, rot180 → `hflip,vflip`, the four w/h-swapping states → one `transpose`. Fused nodes are named `<first chain node>_fused` and keep origins of every node they replace (ADR 0011).
- **Always on**: `compile` runs the pass by default; `{ passes: false }` turns rewrite passes off. The playground shows the optimised command, highlights fused filters with their origin nodes, and has a "without optimisations" toggle.
- **Tests**: golden strings, plus md5 of fused vs unfused output in the same test on `testsrc` in yuv420p, rgb24 and an odd size (formats `transpose` can't take directly convert and break md5 equality).
- Known identities: `transpose=1,hflip,transpose=1` ≡ `hflip`; `transpose=1,hflip,transpose=2` ≡ `vflip`.

## Serialization (JSON format v1)

Rationale: [ADR 0005](adr/0005-json-format-v1.md).

```json
{
  "format": "lovely-nodes",
  "version": 1,
  "nodes": {
    "/in1":     { "type": "ffmpeg::input::v1",     "parms": { "file": "a.mp4" } },
    "/rotate1": { "type": "ffmpeg::transpose::v1", "parms": { "dir": "clock" }, "flags": { "display": true } }
  },
  "wires": [
    { "from": { "node": "/in1", "output": 0 }, "to": { "node": "/rotate1", "input": 0 } }
  ]
}
```

- **Shape mirrors memory**: a flat `nodes` object keyed by path, a flat `wires` array. The root network `/` is implicit. No UI data.
- **API**: `loadGraph(json: unknown, types) → { ok: true, graph } | { ok: false, errors }`; `saveGraph(graph)` returns the document object (the caller stringifies).
- **Deterministic save**: nodes sorted by path, wires by their `to` end, keys in a fixed order, so save → load → save is byte-identical and git diffs read well.
- **Format migrations**: `version` is an integer. The loader runs a chain of pure `migrateNtoN+1(unknown) → unknown` functions, then validates. Save always writes the latest version. A version newer than the library is a load error. Each past version keeps a fixture that must still load.
- **Node type versions**: a node keeps the exact type version it was saved with (`ffmpeg::transpose::v1`); adapters keep every version they still support registered. Load never upgrades a node.
- **Load rejects** (nothing loaded): not JSON; wrong `format`; unknown `version`; malformed structure (missing fields, wrong primitive kinds, bad path syntax); a node whose parent path does not exist; two wires into one input; a wire to a missing node; a gap in a multi-input's range (any number of wires is fine).
- **Load accepts, `validate` reports a problem**: unknown node type (the node is kept as-is with its raw parms, so it survives load → save; compiling through it fails); port index out of range; port type mismatch; parms the type does not declare (kept).
- **Missing data is filled**: parms missing from the file get the type's defaults on load (so agents may write minimal JSON); missing `flags` means all off.

## Command catalog

Commands are a discriminated union on `type`:

| Command | Payload | Effect | Inverse |
|---|---|---|---|
| `node/create` | `nodeType` (`type` is the command's own discriminant), `parent` (network path), `name?`, `parms?`, `flags?` | auto-names or suffixes the name; fills every parm from the type's defaults; the first node in a network gets display, and `flags.display` moves it here | `node/delete` of the path actually created, then `flag/set display true` on the previous holder if display moved |
| `node/delete` | `path` | deletes a subnet's subtree with it; also removes every wire touching the node, compacting the multi-inputs it fed; deleting the display node moves display (see Flags) | `node/create` with the same type, parent, name, parms and flags (display included, which takes it back), then the subtree (parents first, then its inner wires), then `wire/connect` for each removed wire (into another node's multi-input: re-inserted as for `wire/disconnect`) |
| `node/reparent` | `path`, `parent` (network path: `/` or a subnet), `name?` (default: the current name) | moves the node and its subtree into `parent`, re-keying paths and rewriting wires as rename does; suffixes a taken name; refuses while the node has wires to nodes outside the moved subtree, and a `parent` that is the node or inside its subtree. Display: the node arrives with it only when `parent` was empty, and without it into a network that has a display node; if it held display, display moves in the network it left as on delete | `node/reparent` back to the old parent with the old `name`, then `flag/set display true` on the old path if display moved in the network it left |
| `node/rename` | `path`, `name` | re-keys the node and its descendants, rewrites wires; suffixes a taken name | `node/rename` back (the old name is free) |
| `wire/connect` | `from { node, output }`, `to { node, input }` | an occupied input is replaced, as in Houdini; onto a multi-input, an index past its last wire appends at the end | `wire/disconnect`, or `wire/connect` of the replaced wire |
| `wire/disconnect` | `to { node, input }` | from a multi-input, later wires shift down by one | `wire/connect` of the removed wire; from a multi-input (not its last wire), `wire/connect` at the end then `wire/reorder` back to its position |
| `wire/reorder` | `node`, `from`, `to` (flat input indices of wires in its multi-input) | moves the wire at `from` to `to`; the ones between shift by one | `wire/reorder` with `from` and `to` swapped |
| `parm/set` | `path`, `parm`, `value` | refused on a parm fixed at creation (a subnet's `inputs`, `outputs`) | `parm/set` with the old value |
| `flag/set` | `path`, `flag`, `value: boolean` | setting display clears it on the siblings; `display: false` is an error | `flag/set` with the old value (for display, `flag/set display true` on the previous holder) |

The catalog is closed under inversion: every inverse is built from these same commands. Editor gestures (insert onto a wire, shake to disconnect) are transactions of these commands, not commands of their own.

### Applying commands

- `applyCommand(graph, command, types)` and `applyTransaction(graph, commands, types)` are pure (`types` is the immutable node type registry, needed to check types and fill parm defaults) and return `{ ok: true, graph, inverse: Command[], events } | { ok: false, error }`. They never throw on a bad command.
- A transaction is all-or-nothing: commands apply in order; if one fails, the result is that error and the original graph is untouched, with no events. Its inverse is the commands' inverses concatenated in reverse order.
- Errors are a discriminated union: path not found, parent is not a network, unknown node type, port index out of range, wire across networks, wire that would create a loop (as in Houdini), no wire at an input (disconnect, reorder), undeclared parm or wrong value kind, malformed name, clearing the display flag, reparenting into the node's own subtree (`reparent-into-own-subtree`), reparenting a node wired to nodes that stay behind (`reparent-with-outside-wires`, carrying those wires). A port type mismatch is not an error ([ADR 0004](adr/0004-hybrid-port-typing.md)).
- Invariant, tested for every command: applying a command and then its inverse returns the original graph.

### Store

- The store holds the current graph and nothing else ([ADR 0013](adr/0013-history-lives-in-the-editor.md)). `dispatch(commands)` applies one transaction and returns its result, inverse included; listeners get the events. Undo history lives in the editor (see "History").

API:

```ts
createStore({ graph, types })
store.getGraph()
store.dispatch(commands)        // → transaction result (ok with inverse, or error)
store.subscribe(listener)       // → unsubscribe
store.replace(graph)            // e.g. after loading a file: emits graph:replaced
```

## Event catalog

Events are past-tense facts, discriminated on `type` with a colon (`node:created`); commands use a slash (`node/create`). One command can emit several events. Each event carries enough to update a view without reading the graph.

| Event | Payload | Emitted by |
|---|---|---|
| `node:created` | `path`, `nodeType` | `node/create` |
| `node:deleted` | `path` | `node/delete`, after a `wire:disconnected` for each of its wires (a subnet's inner wires included); a deleted subnet's descendants come first, innermost first |
| `node:renamed` | `renames: { from, to }[]` (the node and every descendant) | `node/rename` and `node/reparent` (a reparent is a rename across networks, so path followers need nothing new); rewritten wires get no events of their own |
| `wire:connected` | `from`, `to` | `wire/connect` |
| `wire:disconnected` | `from`, `to` (into a multi-input: later wires have shifted down by one) | `wire/disconnect`; `wire/connect` replacing a wire; `node/delete`, highest input first per node |
| `wire:reordered` | `node`, `from`, `to` | `wire/reorder` |
| `parm:changed` | `path`, `parm`, `value`, `previous` | `parm/set` |
| `flag:changed` | `path`, `flag`, `value` | `flag/set`, and `node/create` / `node/delete` / `node/reparent` when they move display (after `node:renamed`, with new paths); a display move emits one per affected node |
| `graph:replaced` | — | `store.replace` |

### Delivery

- Batched per transaction: each listener is called once per successful dispatch or replace, after the new graph is in place, with `{ events, graph, source: "dispatch" | "replace" }` (undo and redo are dispatches made by the editor, ADR 0013). A failed dispatch notifies nobody.
- Synchronous. A dispatch (or replace) from inside a listener applies at once and returns its result, but its batch is queued and delivered after every listener has seen the current batch, so all listeners see batches in the same order. A listener that throws aborts the rest of that delivery, including queued batches; the error reaches the outer caller and the graph change stays.

## MVP scope

- Core: model, commands and their inverses, events, JSON, traversals.
- Editor: Tab search, wiring, flags, subnets.
- ffmpeg adapter with ~15 nodes: input, output, scale, crop, trim, overlay, concat, fps, drawtext, amix, volume, split, transpose, hflip, vflip. Built so far: testsrc, input, output, transpose, hflip, vflip (stage 1); scale, crop, trim, fps, overlay, drawtext, sine, volume, and audio through input and output (stage 2).
- Compile to `filter_complex`; the playground is a minimal Houdini-style editor (network view, Parameter panel, Tab menu) showing the compiled command, problems and JSON. No frame rendering (see ADR 0006).

Later: inline expand of subnets as an alternative view (prototype variant C, branch `prototype/subnet-navigation`), nested network boxes, digital assets (collapse to subnet + promote parms), the build123d adapter, the expression system together with node references (Houdini spare inputs).

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- Expression syntax.

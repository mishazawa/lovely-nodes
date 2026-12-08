# Architecture

Single source of truth for layers, module responsibilities, data model, the command and event catalog, and dependency rules. A change that shifts any of this updates this file and adds an ADR in `docs/adr/` in the same change. The editor's parts are specified in [docs/editor/](editor/); this file holds only the rules they share.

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

`core`, `editor` and `adapter-ffmpeg` are published to npm as `@lovely-nodes/*`, in lockstep at one version, by a `v<version>` tag on `main` ([ADR 0018](adr/0018-publishing-to-npm.md), [docs/releasing.md](releasing.md)). Each package's public API is what its `src/index.ts` exports; the editor's `src/internals.ts` (`@lovely-nodes/editor/internals`) is published too, with no stability promise.

## core

- **Graph model**: nodes, wires, subnets, blocks, paths, flags, parms. A parm value may be an expression ([ADR 0023](adr/0023-expressions-and-parm-references.md)); its parm references (`(ch ../box1/sizey)`) are core's to find and rewrite, and so are the paths `node` parms hold ([ADR 0029](adr/0029-blocks-and-node-parms.md)).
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
- **Rename re-keys.** Renaming a node re-keys it and every descendant, and rewrites every wire and every parm reference that refers to those paths, inside one command, so its inverse restores all of it.
- **Names.** Letters, digits and `_`; not starting with a digit; unique among siblings. A new node is named from its type plus the lowest free number (`transpose1`). An explicit name that is taken (on create or rename) is not rejected: its trailing digits, if any, are replaced by the lowest free number for the remaining stem, as in Houdini (`node1` taken → `node2`; `node` taken → `node1`); the command result and event carry the name actually used.
- **Node type reference.** `namespace::name::vN`, e.g. `ffmpeg::transpose::v1`; the namespace is the adapter. A node type declares its fixed inputs, an optional multi-input, outputs (each with an optional display label and `help`), `minInputs` (how many leading fixed inputs are required, as in Houdini; may be 0; defaults to all) and parm templates. Optional display data ([ADR 0017](adr/0017-node-type-labels-and-help.md)): `label` (`Flip Horizontal`), `description` and `aliases`, and on each port a short `label` and a `help` (the input row's tooltip in the Parameter panel, the port's line in the reference); never saved in graphs, and nodes are still named after the type (`hflip1`). `nodeReferenceMarkdown(types, { title, intro })` renders a reference page from them. Handling nodes of an older type version belongs to the JSON format decision.
- **Ports by index.** Inputs and outputs are numbered from 0. An input takes at most one wire; an output can feed many. A wire is `{ from: { node: Path, output: number }, to: { node: Path, input: number } }` and is identified by its `to` end. Both ends are in the same network.
- **Wire lookups** ([ADR 0020](adr/0020-wire-index-cached-by-list.md)). The wires stay one flat array sorted by the `to` end. `wires.ts` answers "the wire into this input", "the wires into this node", "the wires out of this node" and "does A reach B" from an index derived from that array (`wire-index.ts`), built on first use and cached by the array's identity, so each lookup costs no scan and `validate` and the loop check of `wire/connect` grow linearly with the graph. The rule the cache rests on: **a wire array is never changed in place once it is part of a graph**; code that builds a new array may `push` and `sort` it only while it is still local. Core exports `wireInto`, `wiresInto` and `wiresFrom`, so packages above it (the editor's `scene`) read wires the same way instead of scanning `graph.wires` per node or port.
- **Multi-inputs** ([ADR 0008](adr/0008-multi-inputs.md)). Besides its fixed `inputs` (each keeps its index; an optional one may stay empty), a node type may declare one `multiInput: { accepts, label?, min? }`, always after the fixed inputs: an ordered list of wires (Houdini's Merge). Numbering is flat: its wires continue the input numbering (with one fixed input they are inputs 1, 2, 3, …), so the wire shape is unchanged. The list has no gaps: connecting past its end appends, removing a wire compacts it, and `wire/reorder` changes the order.
- **Parm templates.** A node type describes each parm Houdini-style: `{ name, label?, type: "int" | "float" | "string" | "toggle" | "menu", default, menuItems?, menuLabels?, range?, multiline?, menu?, help? }` (`ValueParmTemplate`), or a button, `{ name, label?, type: "button", help? }` (`ButtonParmTemplate`); `holdsValue(template)` tells them apart. `help` is the editor's tooltip and the reference page's text (ADR 0017). A **button** ([ADR 0026](adr/0026-button-parms.md)) holds nothing: nodes never store it (`node/create` gives it no entry, `parm/set` and a `node/create` override refuse it with `parm-is-button`, load drops a value stored under its name); pressing it in the editor is the intent `parm/press`, which tells the host and changes no graph. `multiline: true` on a `string` parm is a hint for the editor that the value is several lines (a code snippet, Houdini's VEXpression field): the Parameter panel draws a multi-line field; the value stays one plain string, so commands and the JSON format are unchanged, and other parm kinds ignore the hint. `menu: "replace" | "toggle"` (`StringMenuMode`) on a `string` parm is another editor hint ([ADR 0027](adr/0027-string-parms-with-a-host-menu.md)): the Parameter panel puts a menu button beside the field, whose choices the host supplies when it opens (`parmMenuItems`); a pick replaces the text, or toggles a whitespace-separated token in it. The text stays free to edit, a pick is a plain `parm/edit`, and other kinds ignore the hint. A menu value is stored as one of its `menuItems` tokens (a string); `validate` reports a token not in the list (an expression is not checked). A **`node` parm** ([ADR 0029](adr/0029-blocks-and-node-parms.md), not built yet), `{ name, label?, type: "node", default, help? }`, holds a path to a node, relative to the holder or absolute, `""` naming none (Houdini's operator path); any node type may declare one. It is stored as a plain string (JSON format v1 unchanged), rewritten on rename, reparent, copy and paste by the same rules as parm references (**References**), and a non-empty path that names no node is a `broken-node-path` problem. Tuples (`size` > 1, as Houdini's parm tuples), hard `min`/`max`, folders and visibility conditions come later as new optional fields.
- **Parms.** A node stores every parm its type declares, filled from the defaults at creation, so changing a type's defaults never changes saved graphs. `ParmValue = number | string | boolean | { expr: string }` ([ADR 0023](adr/0023-expressions-and-parm-references.md)).
- **Expressions.** The object form `{ expr: string }` is an **expression**: text a parm holds in place of a plain value (`isExpression(value)`). What it means (operators, functions, types, evaluation) belongs to the adapter, which coerces its result to the parm's kind; core gives the text no meaning. Any parm kind that holds a value may hold one (`int`, `float`, `string`, `toggle`, `menu`; a button holds nothing), except the parms fixed at creation (a subnet's `inputs`, `outputs`), which need a plain value. Checks on the value are skipped for an expression: its kind in `node/create` and `parm/set`, and in `validate` a menu token not in the list or a boundary node's port number. An empty `expr` is allowed. Core finds, resolves, substitutes and rewrites the parm references in the text (below, and **References**); `node/rename` and `node/reparent` rewrite them (**References**), and so do the editor's copy, paste and duplicate ([selection.md](editor/selection.md)); `validate` reports broken references and reference cycles (**Validation**).
  - **What core reads in an expression** ([ADR 0023](adr/0023-expressions-and-parm-references.md)): only **parm references**, written `(ch path)`: `(ch`, at least one whitespace (tabs and newlines count), a path of `[A-Za-z0-9_./]`, optional whitespace, `)`. The path is relative to the node holding the expression or absolute; its last segment is the parm name, so `(ch tz)` is the holder's own parm. Every occurrence that fits is a reference, whatever stands before `(` and inside an adapter's string literal too; text that does not fit (`max(ch ../a, 2)`, `(chair)`, an unclosed `(ch ../a`) is text, never an error. The one escape: `\(ch` is not a reference. Everything else in the text (strings, comments, operators, other `\`) is opaque to core and belongs to the adapter. `parm-reference.ts` holds the hand-written lexer, `findReferences(text) → { start, end, path }[]` (the span covers the whole form), and the adapter's helper `substituteReferences(text, replace)`, which replaces each form with `replace`'s text and turns `\(ch` into `(ch`; `resolveReferencePath(holder, path) → { node, parm } | null` (`resolve-reference-path.ts`) gives the absolute target, null when the path climbs above the root, and `referencePathBetween(holder, target)` writes the shortest relative path back (`../box1/sizey`), as rewriting and the editor's Paste Relative Reference do.
- **References** ([ADR 0023](adr/0023-expressions-and-parm-references.md)). A parm reference may point anywhere in the graph, in any direction (neighbours, a subnet's own parms, out across levels, into another subnet); no command refuses one, and wires and references form no common cycle.
  - **Rewriting.** `rewriteReferences(text, { holderFrom, holderTo, moved }) → string` (`rewrite-references.ts`) is the one function every rewrite goes through (rename, reparent, copy and paste). `holderFrom`/`holderTo` are the old and new path of the node holding the expression (equal when it stayed); `moved` is a `Map` from old to new absolute node paths, in which a mapped node's descendants move with it, so the moved roots are enough; listing descendants too is allowed and the deepest entry wins. Each reference is resolved from `holderFrom`, mapped through `moved` and written back from `holderTo` in the same style. Its text is kept exactly, non-normalised paths included, whenever it still names the mapped target read from `holderTo` (a holder renamed in place keeps every relative path that does not climb through itself); otherwise an absolute path is written `/node/parm` and a relative one as the shortest relative path (`../` up to the common ancestor, then down). Only the path inside the form changes, its whitespace stays. A reference that climbs above the root, an escaped `\(ch` and all other text are left as written. For copy and paste, `moved` maps the copied nodes (the holder included) to their copies, so a reference to a node copied along follows its copy and one to a node outside keeps its target, recomputed from where the copy lands.
  - **On rename and reparent** (`rewrite-moved-references.ts`): the parms rewritten are those holding a reference into the moved subtree (`referencesInto`) and the expressions held inside it, each with `moved` = the moved node's old and new path and `holderTo` the holder's new path; only parms whose text changes count. Each gets one `parm:changed` (new path), and the command's inverse ends with a `parm/set` of its old text (old path), so undo never rewrites back and non-normalised paths return byte for byte. `node/delete` rewrites nothing: the reference dangles and resolves again when the delete is undone. Collapse and extract are transactions of `node/reparent`, so they keep every reference on the same nodes.
  - **Reference index** (`reference-index.ts`), modelled on the wire index ([ADR 0020](adr/0020-wire-index-cached-by-list.md)): derived from `graph.nodes`, built on first use and cached in a `WeakMap` keyed by that table, so commands that leave the nodes alone (wire edits) keep it and any parm, rename or reparent change builds it again in one linear pass. The rule the cache rests on: **a node table is never changed in place once it is part of a graph.** Only expressions are read. Shape: `held: Map<holder node path, Map<parm, { reference, target }[]>>` (the references each parm holds, in text order; `target` is the resolved absolute `{ node, parm }`, null above the root; parms with none are absent) and `into: Map<node path, { path, parm, reference, target }[]>` (every reference whose target node is that node or below it, filed under the target node and each of its ancestors, `/` included; above-root references are absent). Neither checks that targets exist. Lookups: `referencesHeldBy(graph.nodes, path, parm)` and `referencesInto(graph.nodes, path)` (node or subtree), both exported, `[]` when there are none; lists follow the node table's order, then parm order, then text order. `held` gives the parm-to-parm edges for `validate`'s `broken-reference` and `reference-cycle` (`referenceCycles(graph.nodes)` in `reference-cycles.ts`, cached per table the same way); `into` gives the parms a rename or reparent must rewrite besides the moved holders' own.
- **Flags.** `flags: { display?: true; bypass?: true }`; missing means off, and new flags are added the same way without a format migration. Display works as in Houdini: a non-empty network always has exactly one display node. The first node created in a network gets it; setting it on a node clears it on the siblings; deleting the display node moves it to the node wired into its input 0, else to the first remaining sibling by name (dots are skipped, see Dots); it cannot be cleared without setting it elsewhere. All of this happens inside the same command.
- **No UI data in core.** Position, color, shape and other cosmetics are owned by the editor, which keeps its own table in step by following core's rename and delete events. A graph saved by core carries no layout; the editor's history covers both graph and layout (ADR 0013).
- **Port types (hybrid).** Every port declares a type, a string the adapter defines (`video`, `audio`; later `Part`, `Sketch`, …); core compares strings and gives them no meaning. An output produces exactly one type; an input declares the set it accepts, where `*` accepts anything. Types never block an edit: `connect` and loading always succeed regardless of type. Types serve the UI (wire colour, Tab-menu filtering, port choice on drop-onto-wire) and `validate`. Rationale: [ADR 0004](adr/0004-hybrid-port-typing.md).
- **Validation.** `validate(graph)` is a pure function returning problems attached to node paths: type mismatches on wires; an empty required input (unwired, or fed "nothing" through a bypassed node with an empty input 0); a multi-input with fewer than `min` wires that receive something. An empty optional input is not a problem.
  - **References** ([ADR 0023](adr/0023-expressions-and-parm-references.md)), checked on every node, one of unknown type too, without the type registry. **`broken-reference`** `{ type, path, parm, reference, target, reason }`, one per broken reference, on the node and parm holding it: `reference` is the path as written, `target` the absolute parm path it resolves to (`/net/box1/sizey`, `referenceTargetPath`), `null` when it climbs above the root; `reason` is `"above-root"`, `"no-node"` (no node at the target's node path) or `"no-parm"` (the node does not hold that parm in `node.parms`; an unknown-type node's kept parms are valid targets). **`reference-cycle`** `{ type, path, parm, cycle }` on every parm in a parm-to-parm cycle, a self-reference included. `cycle: { path, parm }[]` is the parm's strongly connected component in the reference graph (the parms that reach each other through references), sorted by node path, then parm name, the same list on each member; parms that only lead into a cycle are not in it. Found by `referenceCycles` (Tarjan, iterative), linear in the references. Cycles are reported, never refused: one also closes through rename, reparent, undo and load. A node's reference problems come after its parm problems, per parm in the node's parm order: the broken references in text order, then the cycle. No syntax checks: the expression's syntax is the adapter's. `validate(graph, types, { references })` resolves references against another node table: an adapter validating part of a graph (the ffmpeg compile's upstream subgraph) passes the whole graph's, so a reference out of the part is not broken and a cycle through the rest is found. A bypassed node is a pass-through ([ADR 0016](adr/0016-bypass-is-a-pass-through.md)): nothing on it is type-checked, and its consumers are checked against the type it forwards (what reaches its input 0), so a mismatch shows on the consumer. A compile fails only on problems in the compile target and its upstream nodes; problems in other branches do not block it. No generic ("same as input N") port types in stage 1: ffmpeg keeps `split` and `asplit` as separate node types.
- **Subnets** ([ADR 0012](adr/0012-subnet-model.md), [ADR 0014](adr/0014-subnet-ports-and-commands.md)). `core::subnet::v1` has `inputs` (min 4) and `outputs` (min 1) ports, typed `*`, fixed when the node is created (int parms that `parm/set` refuses); `portsOf(node)` gives any node's ports. Inside, `core::subnet_input::v1` nodes (parm `input`) stand for its inputs and `core::subnet_output::v1` nodes (parm `output`) for its outputs; without one, output 1 falls back to the inner display node. Both are valid only inside a subnet. Core exports these three types as `coreNodeTypes`, registered next to an adapter's. `validate` checks types through the boundary as it does through bypass (`effectiveSource` follows bypass and boundaries), and reports a boundary node outside a subnet or naming a port the subnet lacks, a consumed subnet output with nothing inside standing for it, and a node whose parent is not a subnet. A `subnet_output`'s own input is optional: an empty one is reported by the outer consumer. Compile flattens subnets before rewrite passes. `collapseIntoSubnetCommands` / `extractSubnetCommands` plan collapse and extract as transactions. Navigation and editing in the editor: [editor/subnets.md](editor/subnets.md).
- **Blocks** ([ADR 0029](adr/0029-blocks-and-node-parms.md), not built yet), Houdini's Block Begin / Block End: a part of a network an adapter repeats or feeds back. A node type may declare a role, `block: { role: "begin" | "meta", link } | { role: "end" }`, `link` naming one of its own `node` parms; adapters register the block types with their own parms (iterations, stop condition on the end; what a meta outputs) and give the block its meaning. A begin has one input (the initial value) and one output, an end one input and one output, a meta no inputs; a `*` output on a begin or end forwards the type reaching its input 0, as bypass does. Links go **begin → end and meta → end**: a block is one end, exactly one begin and any number of metas naming it, in the same network. A link is a plain path, never an expression. `validate` checks only the structure: `block-link` on a begin or meta whose link is an expression, empty, broken, not an end or in another network; `block-begin-count` on an end named by no begin or by several; `block-order` on a begin or meta that does not reach its end along wires. Wires from the body to outside and from outside into it are allowed; their meaning is the adapter's. The **body** is every node a begin or meta reaches that reaches the end; `blocksOf(graph, network, types)` gives `{ end, begin, metas, body }` per block. Collapse and extract refuse to split a block (`splits-block`); `node/reparent` does not, and `validate` reports the split. Copies follow the general rule (a copied begin or meta keeps its end unless the end was copied too); deleting an end deletes nothing else.
- **Dots** ([ADR 0015](adr/0015-dots-boxes-notes-and-scene-file.md)). `core::dot::v1` is a 1 → 1 node typed `*` whose output fans out to any number of wires; its input is optional; it is in `coreNodeTypes`. No display or bypass flag: `flag/set` on a dot and `node/create` of a dot with a flag are refused (`flag-on-dot`), and loading drops a dot's flags. Display never lands on a dot: the first node rule and the successor rule skip dots (the successor looks up through dots to the node feeding them, else takes the first sibling that is not a dot), so a network holding only dots has no display node. `validate` looks through it like a bypassed node (`effectiveSource` and `sourceThroughSubnets` follow dots): a type mismatch lands on the consumer, and an empty dot input is an `empty-input` on each consumer, never a problem on the dot. Compile removes dots in `flattenSubnets`, before rewrite passes, so fusion folds across a dot; a dot target compiles what feeds it.

## editor

Network view, DOM Parameter panel generated from parm templates, Tab menu, keymap as config (Houdini-like defaults), and a viewer slot driven by the display flag of the **current network** ([ADR 0019](adr/0019-editor-state-and-editor-store.md), "What the viewer shows"): inside a subnet the viewer shows that subnet's display node, whether or not it has a `subnet_output`; the application reads the current network from the editor state (`state.navigation.network`), takes its display node as the compile target, and recomputes on `network:changed` and on graph events (`flag:changed` among them). The playground does this with `displayNodeOf(graph, network)` (`playground/src/viewer.ts`) and names the shown node in the command panel when it is not in the root network. Talks to core **only through commands and events**.

### Public API

Settled in [ADR 0019](adr/0019-editor-state-and-editor-store.md), "Public API":

```ts
mountEditor({ network, parms, graph | store, types, data?, keymap?, shake?, onRefused?, onParmPress?, parmMenuItems? })  // → { store, editorStore, destroy }
createEditorStore({ store, types, data?, shake?, onRefused?, onParmPress? })   // one per core store
mountNetworkView({ element, editorStore, keymap? })  // → { frameAll, destroy }
mountParmPanel({ element, editorStore, parmMenuItems? })  // → { destroy }

editorStore.getState()      // EditorState
editorStore.getGesture()    // the running gesture, or null
editorStore.getData()       // the slice saved in a scene file (EditorData)
editorStore.getScene()      // the scene of the current network, built once per state (shape in /internals)
editorStore.getProblems()   // validate's problems of the current graph, then the host's
editorStore.setProblems(problems)          // the host's own problems (cook errors), replaced as a whole
editorStore.dispatch(intent)               // → { ok, message }
editorStore.undo() / redo() / canUndo() / canRedo()
editorStore.replace(graph, data)           // a loaded scene: selection emptied, history cleared
editorStore.subscribe(listener)            // → unsubscribe; { state, gesture, graph, events, message }
editorStore.destroy()
```

- **Parameter panel and expressions** ([ADR 0023](adr/0023-expressions-and-parm-references.md), [ADR 0028](adr/0028-typing-expressions-and-pasting-references.md)): an expression is typed into any parm field. In an int, float, menu or toggle field, text that is not a value of the kind is stored as `{ expr }`; in a string field, text wholly wrapped in backticks is (a leading backslash escapes it); Alt+E gives a toggle or menu a text field. A parm holding an expression shows its text editable, marked as an expression, with no slider or ladder (`PanelParm.expression`); its problems colour the field and are its tooltip. A right click on a parm opens its context menu: Copy Parameter (`editorStore.copyParm` / `getCopiedParm`, beside the state like the host's problems), Paste Relative / Absolute Reference (`(ch path)`, the relative path from core's `referencePathBetween`), Paste Value (an expression rewritten for the new holder), Delete Expression (the host's `evaluateParm(path, parm)` value, else the default) and Revert to Default, each one `parm/set` through `graph/edit`. `describeProblem` also describes the adapter's `expression-unsupported`, `broken-reference` (`w: (ch ../gone/x) → /gone/x names no node`) and `reference-cycle` (`x is in a reference cycle with y, /b/p`, or `x references itself`); the network view marks a node with either red like any problem. Details in [network-view.md](editor/network-view.md).
- **String parms with a host menu** ([ADR 0027](adr/0027-string-parms-with-a-host-menu.md)): `parmMenuItems(path, parm) → readonly { token, label? }[]` (types `ParmMenuItems`, `ParmMenuItem`), an option of `mountParmPanel` and `mountEditor`, gives the choices of a `string` parm whose template has a `menu`, asked for each time its menu button is pressed, so they can follow what the host cooked (an input geometry's groups). The menu is a list on `document.body` that the panel's redraws leave open; it checks the tokens the text holds (toggle) or the item equal to it (replace), shows a greyed "nothing to pick" row for an empty list, and closes on a pick, Escape, Tab, a press elsewhere or a move to another node. A pick reads the parm's text at that moment (an expression counts as empty), makes the new text (`pickParmMenuItem`) and dispatches one `parm/edit`, so one history entry; no new intent. Without `parmMenuItems` such a parm is a plain text field.
- **Problems supplied by the host** ([ADR 0024](adr/0024-problems-supplied-by-the-host.md)): what only an adapter knows (a snippet that does not compile, a cook error, a missing file) reaches the nodes through `editorStore.setProblems(problems)`, a list of `AdapterProblem` `{ type: "adapter", path, severity: "error" | "warning", message, parm? }` replaced as a whole each time the host's cook finishes (an empty list clears it). `message` is the adapter's own text, shown as it is (`describeProblem` returns it); `parm` ties it to one parm, whose label the Parameter panel then colours. The editor shows them together with `validate`'s (`getProblems()`: `validate`'s, then the host's; type `EditorProblem`): the network view marks a node with an error red and one with only warnings yellow (`--ln-warning`), and the panel lists them. They are the host's: not part of the graph or of `EditorState`, never saved or undone, and never changed by the editor (kept through a rename and a loaded scene until the next `setProblems`; one whose path names no node is not shown). A new list notifies once with `problems:changed`; a list equal to the one held notifies nothing. Allowed while a gesture runs.
- **Blocks and node tools** ([ADR 0029](adr/0029-blocks-and-node-parms.md), not built yet): the host passes `tools` (`{ name, label, description?, aliases?, fragment }[]`) to `mountEditor` and `createEditorStore`; the Tab menu lists them beside the node types, and a pick pastes the fragment at the menu's point through `fragment/paste`, one history entry. An adapter ships a block (begin, end, meta, wired and linked) as a tool. The network view draws a rounded area behind each block's begin, metas, body and end, as Houdini's blob, in the block's colour (`--ln-block` until nodes have colours). The Parameter panel shows a `node` parm as a text field holding the path.
- `mountEditor` is an assembly with no logic of its own: core's store (made from `graph` unless `store` is given), the editor store, the network view and the Parameter panel. The three building blocks can be used alone.
- The editor store also has `getGraph()` and the read-only `types` it was made with: the network view and the panel take only `editorStore` and read the graph and the node types through it. Core's store is not exposed by the editor store; `mountEditor` returns it.
- **Two entry points.** `@lovely-nodes/editor` exports the assembly, the building blocks, the types (editor state, editor data, intents, events, the notification, the gesture, keymap and options), scene file load and save, the clipboard fragment that `fragment/paste` takes, and the texts shown to the user (`describeProblem`, `describePlanError`), with the types of the host's problems (`AdapterProblem`, `EditorProblem`, `ProblemSeverity`). `@lovely-nodes/editor/internals` (`packages/editor/src/internals.ts`) exports the rest: the pure planners, gesture steps, follow functions, the scene, drawing and geometry, the history model, keymap matching and the DOM widgets. **It has no stability promise**: it may change in any release with no changelog line. `entry-points.test.ts` lists what the main entry exports.
- The editor runs with no DOM: `createEditorStore` with no screens, intents in, notifications out, plain JSON both ways (`headless-json.test.ts`).
- **Tests**: the pure functions are tested headless in Node; the DOM modules in a real browser, in `*.dom.test.ts` files run by Vitest's browser mode in Playwright's Chromium ([ADR 0025](adr/0025-dom-tests-in-a-real-browser.md)), for what only a browser shows (focus, the order of events, what a redraw does to the element in use).

### Editor state

| Field of `EditorState` | What | Saved in the scene file | In the history |
|---|---|---|---|
| `layout` | node positions | yes | yes |
| `boxes` | network boxes, sticky notes, membership | yes | yes |
| `navigation` | current network and the view of each network | yes | no |
| `selection` | selected nodes or wire, current node | no | no |
| `selectedItem` | the selected box or note | no | no |
| `overlay` | what is open over the network (Tab menu, node menu, in-place text editor), at most one | no | no |

- The saved part is `getData()` (`editorDataOf(state)`). The current view is `navigation.views[navigation.network]`; a network with no view is framed on first show. Every node has a position: a pure auto-layout fills in missing ones after any change, and auto-placed positions are not history entries.
- Not state: the toast (a step's `message`, handed to listeners once); raw input (hover, the last pointer, double-click memory, held keys, a pan in progress), which stays in the DOM module and reaches steps as fields of an intent; the scene and `validate`'s problems, which are derived; the host's own problems (`setProblems`, [ADR 0024](adr/0024-problems-supplied-by-the-host.md)), which the editor store holds beside the state and never changes. The editor store derives the scene once per state, drag, graph and host problems, problems marked, from the previous scene ([ADR 0022](adr/0022-scene-built-from-the-previous-one.md)): `getScene()` is what the network view draws and the next pointer step hit-tests.
- A foreign `store.dispatch` is followed with the same pure function and notified, never recorded; existing entries stay and follow its renames. The editor store knows its own batch by the dispatch it made; a `replace` is never its own. On a foreign `store.replace` it keeps the data of paths that still exist, empties the selection, goes to the root if the current network is gone, closes what is open and clears the history; a running gesture is dropped. A foreign graph change during a gesture completes it as it is.
- Refusals (by ownership, a step, or core): a one-shot step leaves the state unchanged; a step inside a gesture is skipped; a refused release completes the gesture with what it has done. A gesture never hangs. Every refusal returns and notifies a message. A transaction core refuses is also reported as plain data `{ action, message, error }` (`Refusal`: the intent type or `undo`/`redo`, and core's `CommandError`) to the `onRefused` option of `createEditorStore` and `mountEditor`, or written to the console without one; refusals by ownership or by a step are expected answers and are not reported.

The rules every part of the editor follows:
- The editor reads the graph from the store and changes it only by dispatching catalog commands; a gesture is one transaction, never a command of its own.
- Editor data (positions, boxes, notes, views) stays out of the graph and is keyed by path; it follows core's `node:renamed` and `node:deleted` events. It lives in the editor store with the selection, which is editor state but not saved ([ADR 0019](adr/0019-editor-state-and-editor-store.md)).
- Editor parts listen only to the editor store (`createEditorStore`): it follows every change of core's store and notifies once per change with core's events and the editor events. The network view and the Parameter panel draw from its state and redraw on its notifications.
- The editor changes the graph only through the editor store. What the user or an agent asks for is an **intent**, plain data sent with `editorStore.dispatch(intent)` (see "Intent catalog" below): a pure step turns it into a transaction and a new state, the editor store dispatches the transaction, follows core's events, lays the step's changes over the followed state, records one history entry and notifies once. A foreign `store.dispatch` (a script, a test) is followed but not recorded. Pointer input is `pointer/*` intents driving the one gesture the editor store runs beside its state (`getGesture()`), in three phases (start, steps, one entry on completion; cancel leaves none); while it runs the editor store refuses every other intent but navigation, and undo and redo ([editor/gestures.md](editor/gestures.md)). The Parameter panel's slider and ladder are the same gesture (`parm/drag-*`), always live: every step sets the parm, so when to recompute is the application's choice (it waits for `gesture === null` in an "on release" mode).
- One history for graph and editor data, owned by the editor and part of the editor store ([ADR 0013](adr/0013-history-lives-in-the-editor.md), amended by [ADR 0019](adr/0019-editor-state-and-editor-store.md)): one gesture or one-shot intent is one entry, holding the graph inverse and the editor change by what it touched. `undo`, `redo`, `canUndo`, `canRedo` are the editor store's ([editor/history.md](editor/history.md)).
- Decisions live in pure functions (`scene`, the gesture steps, planners that return a transaction); the DOM modules only wire events to them and draw ([ADR 0007](adr/0007-svg-network-view-behind-a-scene.md)). The network view draws the scene on one `<canvas>` ([ADR 0021](adr/0021-canvas-network-view.md)); menus, editors, toasts and the path bar are HTML over it.
- Nothing in `editor` knows about ffmpeg or any other adapter.

Each part has its own spec in `docs/editor/`. Read the one the task touches, and update it in the same change as the code:

| Spec | Covers |
|---|---|
| [network-view.md](editor/network-view.md) | network view, multi-input drawing, Tab menu, layout data, rendering, pan and zoom, auto-layout, playground persistence |
| [selection.md](editor/selection.md) | selection model, copy and paste, the clipboard fragment, Alt+drag duplicate |
| [history.md](editor/history.md) | history entries, undo and redo, refusals, gestures as entries, sliders |
| [subnets.md](editor/subnets.md) | subnet navigation, collapse, extract, undo inside a subnet |
| [boxes-notes-dots.md](editor/boxes-notes-dots.md) | network boxes, sticky notes, how dots are drawn, the scene file and editor section versions |
| [gestures.md](editor/gestures.md) | the gesture in the editor store (phases, ownership, refusals), drop onto a wire, knife, shake, wire stroke, context menu, ladder on number parms |
| [keymap.md](editor/keymap.md) | configurable keys, the default keymap, fixed pointer gestures |

## adapters

Own all domain knowledge: node types, port types, compile/evaluate strategy, rewrite rules.
1. **ffmpeg** (built first): compiles a graph into an ffmpeg `-filter_complex` command. Compiling is pure and browser-safe; ffmpeg itself runs only in the adapter's local integration tests (Node `child_process`), never in the playground. Sources are `lavfi` generators (a generator node type such as `ffmpeg::testsrc::v1`); a file `input` node only compiles to `-i <file>`. Rationale: [ADR 0006](adr/0006-ffmpeg-runs-only-in-local-tests.md).
2. **build123d** (later, but core is designed for it from day one): evaluates node by node in a Python backend with caching; the display flag shows the node's shape in a 3D viewer.

### ffmpeg compile

- **Documentation**: every ffmpeg type has a `label`, a `description` and `help` on every parm; [docs/nodes/ffmpeg.md](nodes/ffmpeg.md) is generated from them and a file-snapshot test keeps it current (ADR 0017).
- **Node types**: `ffmpeg::testsrc::v1` (0 → 1 video; emits the `testsrc2` filter; `size` "320x240", `rate` 25, `duration` 1), `ffmpeg::input::v1` (0 → 2: output 0 video, output 1 audio; `file`), `ffmpeg::transpose::v1` (`dir` menu: `clock`, `cclock`, `clock_flip`, `cclock_flip`), `ffmpeg::hflip::v1`, `ffmpeg::vflip::v1` (1 → 1 video each), `ffmpeg::output::v1` (2 → 0: input 0 video, input 1 audio, both optional; `file`, writes the result). `ffmpeg::output` is a file writer, unrelated to the subnet Output node core will have later; a graph may hold several, and a compile targets one.
- **Blocks** ([ADR 0029](adr/0029-blocks-and-node-parms.md), not built yet): `ffmpeg::block_begin::v1` (link `block`, required input) and `ffmpeg::block_end::v1` (`iterations` int, default 1), no meta. The compile unrolls each block after `flattenSubnets` and before rewrite passes: the body copied `iterations` times in a chain, each copy fed by the previous result; a wire from the body to outside takes the last iteration; 0 iterations passes the begin's input through; an expression in `iterations` is `expression-unsupported`.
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
- **Expressions** ([ADR 0023](adr/0023-expressions-and-parm-references.md)): the adapter evaluates none. A parm holding an expression in the compiled subgraph (the target and its upstream) is a compile problem `expression-unsupported` on that node and parm (`{ type, path, parm }`), reported after `validate`'s problems; nothing is substituted for it. `validate` runs on the upstream subgraph with references resolved against the whole graph, so a broken reference or a reference cycle upstream fails the compile too. An expression elsewhere in the graph does not block the compile.
- **Emit table**: node types stay data; the adapter keeps a separate table `type → emit(parms, { multiInputs })` producing the node's filter chain as `{ name, options }[]` (one generic `name=k=v:k=v` emitter plus special cases; `multiInputs` is the stream count reaching a multi-input, 0 otherwise). A type with no emitter is a compile problem on that node.
- **API**: `compile(graph, types, { target?, sink? }) → { ok: true, args: string[], sourceMap, warnings } | { ok: false, problems }`, pure and browser-safe. `formatCommand(args)` gives a shell-quoted string for the playground and golden tests. `createCompiler(emitters, passes, { streamRules?, checks?, sequential?, generators? })` builds other configurations.
- **Pipeline**: pick the target (default: the display node of the root network; the playground passes the display node of the current network, which may be inside a subnet, where its upstream crosses the subnet inputs to what feeds them from outside) → take the target and everything upstream, across subnet boundaries (only the inside feeding a subnet output that is read, plus the enclosing subnets) → `validate` that subgraph and report every parm in it holding an expression (`expression-unsupported`; problems elsewhere don't block; `validate` looks through boundaries itself) → flatten subnets with core's `flattenSubnets` and remove dots (ADR 0012, 0015): every wire is re-sourced through the boundaries, subnets and their `subnet_input`/`subnet_output` nodes are dropped, nested nodes keep their paths; a subnet target compiles what feeds its output 1 → rewrite passes (repeated until a round changes nothing; origins of new nodes feed the source map, ADR 0011) → infer stream properties → checks (their problems fail the compile) → separate the segments of sequential consumers → emit.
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
- **Expressions** ([ADR 0023](adr/0023-expressions-and-parm-references.md)): a parm may be written `{ "expr": "(* 2 (ch ../box1/sizey))" }` in format v1. The loader accepts an object with exactly one key, `expr`, holding a string (an empty one too); anything else (no `expr`, a non-string, extra keys) is `malformed` at that parm's pointer (`/nodes/~1a/parms/w`). Extra keys are rejected, not dropped, so a round trip never loses data. Save writes the object as it is. A loader of an earlier release rejects a file holding an expression as `malformed`.
- **Load rejects** (nothing loaded): not JSON; wrong `format`; unknown `version`; malformed structure (missing fields, wrong primitive kinds, a parm object that is not `{ expr: string }`, bad path syntax); a node whose parent path does not exist; two wires into one input; a wire to a missing node; a gap in a multi-input's range (any number of wires is fine).
- **Load accepts, `validate` reports a problem**: unknown node type (the node is kept as-is with its raw parms, so it survives load → save; compiling through it fails; `parm/set` may change the parms it holds, any value, so the references in them are rewritten on rename and reparent and undone like any other); port index out of range; port type mismatch; parms the type does not declare (kept).
- **`node` parms** ([ADR 0029](adr/0029-blocks-and-node-parms.md)) are written as plain strings (`"block": "../block_end1"`); the kind is the node type's, so the format does not change.
- **Missing data is filled**: parms missing from the file get the type's defaults on load (so agents may write minimal JSON); missing `flags` means all off.

## Command catalog

Commands are a discriminated union on `type`:

| Command | Payload | Effect | Inverse |
|---|---|---|---|
| `node/create` | `nodeType` (`type` is the command's own discriminant), `parent` (network path), `name?`, `parms?`, `flags?` | auto-names or suffixes the name; fills every parm from the type's defaults (a button gets no entry, and a value for one is refused); the first node in a network gets display, and `flags.display` moves it here | `node/delete` of the path actually created, then `flag/set display true` on the previous holder if display moved |
| `node/delete` | `path` | deletes a subnet's subtree with it; also removes every wire touching the node, compacting the multi-inputs it fed; deleting the display node moves display (see Flags) | `node/create` with the same type, parent, name, parms and flags (display included, which takes it back), then the subtree (parents first, then its inner wires), then `wire/connect` for each removed wire (into another node's multi-input: re-inserted as for `wire/disconnect`) |
| `node/reparent` | `path`, `parent` (network path: `/` or a subnet), `name?` (default: the current name) | moves the node and its subtree into `parent`, re-keying paths and rewriting wires and parm references as rename does; suffixes a taken name; refuses while the node has wires to nodes outside the moved subtree, and a `parent` that is the node or inside its subtree. Display: the node arrives with it only when `parent` was empty, and without it into a network that has a display node; if it held display, display moves in the network it left as on delete | `node/reparent` back to the old parent with the old `name`, then `flag/set display true` on the old path if display moved in the network it left, then `parm/set` with the old text (old path) of every rewritten parm |
| `node/rename` | `path`, `name` | re-keys the node and its descendants, rewrites wires and the parm references that refer into the subtree or are held inside it and no longer name their target (**References**); suffixes a taken name | `node/rename` back (the old name is free), then `parm/set` with the old text (old path) of every rewritten parm |
| `wire/connect` | `from { node, output }`, `to { node, input }` | an occupied input is replaced, as in Houdini; onto a multi-input, an index past its last wire appends at the end | `wire/disconnect`, or `wire/connect` of the replaced wire |
| `wire/disconnect` | `to { node, input }` | from a multi-input, later wires shift down by one | `wire/connect` of the removed wire; from a multi-input (not its last wire), `wire/connect` at the end then `wire/reorder` back to its position |
| `wire/reorder` | `node`, `from`, `to` (flat input indices of wires in its multi-input) | moves the wire at `from` to `to`; the ones between shift by one | `wire/reorder` with `from` and `to` swapped |
| `parm/set` | `path`, `parm`, `value` | refused on a parm fixed at creation (a subnet's `inputs`, `outputs`) and on a button (`parm-is-button`); `value` may be an expression `{ expr }` on a parm of any kind, and its kind is then not checked. A parm the node holds but its type does not declare (an unknown-type node's kept parms, or an undeclared parm kept from a file) takes any value; one it neither declares nor holds is refused (`unknown-node-type` or `undeclared-parm`). So the inverses of `node/rename` and `node/reparent` work on such holders too | `parm/set` with the old value (an expression or a plain value) |
| `flag/set` | `path`, `flag`, `value: boolean` | setting display clears it on the siblings; `display: false` is an error | `flag/set` with the old value (for display, `flag/set display true` on the previous holder) |

The catalog is closed under inversion: every inverse is built from these same commands. Editor gestures (insert onto a wire, shake to disconnect) are transactions of these commands, not commands of their own.

### Applying commands

- `applyCommand(graph, command, types)` and `applyTransaction(graph, commands, types)` are pure (`types` is the immutable node type registry, needed to check types and fill parm defaults) and return `{ ok: true, graph, inverse: Command[], events } | { ok: false, error }`. They never throw on a bad command.
- A transaction is all-or-nothing: commands apply in order; if one fails, the result is that error and the original graph is untouched, with no events. Its inverse is the commands' inverses concatenated in reverse order.
- Errors are a discriminated union: path not found, parent is not a network, unknown node type, port index out of range, wire across networks, wire that would create a loop (as in Houdini), no wire at an input (disconnect, reorder), undeclared parm or wrong value kind, malformed name, clearing the display flag, reparenting into the node's own subtree (`reparent-into-own-subtree`), reparenting a node wired to nodes that stay behind (`reparent-with-outside-wires`, carrying those wires). A port type mismatch is not an error ([ADR 0004](adr/0004-hybrid-port-typing.md)).
- Invariant, tested for every command: applying a command and then its inverse returns the original graph.

### Store

- The store holds the current graph and nothing else ([ADR 0013](adr/0013-history-lives-in-the-editor.md)). `dispatch(commands)` applies one transaction and returns its result, inverse included; listeners get the events. Undo history lives in the editor ([editor/history.md](editor/history.md)).

API:

```ts
createStore({ graph, types })
store.getGraph()
store.dispatch(commands)        // → transaction result (ok with inverse, or error)
store.subscribe(listener)       // → unsubscribe
store.replace(graph)            // e.g. after loading a file: emits graph:replaced
```

## Intent catalog (editor)

What the user or an agent asks the editor to do ([ADR 0019](adr/0019-editor-state-and-editor-store.md), "Intents"): plain data with a `type` named `noun/verb`, sent with `editorStore.dispatch(intent)`. Where an intent means exactly one core command it has that command's name and fields. `point` fields are in network coordinates; screen pixels say so. Each runs as a pure step `intentStep({ state, graph, types }, intent) → { state, transaction, message }`; a refusal (by the step or by core) leaves the state unchanged and notifies only its message; one by core also goes to `onRefused`. Every one-shot intent below is one history entry when it changes the graph, positions, boxes or notes, and none when it changes only the selection, the navigation or the overlay. Undo and redo are the editor store's methods, not intents; copy is not an intent (the edge writes the clipboard), cut is that write followed by `selection/delete`.

Changes: G graph, L positions, B boxes and notes, S selection, N navigation, O overlay. The pointer intents and `gesture/cancel` start, step, complete or cancel the gesture the editor store runs (see "Pointer" below), and so do the Parameter panel's slider and ladder (see "Parameter panel drags" below).

| Intent | Fields | Changes |
|---|---|---|
| `selection/all` | none | S: every node of the current network |
| `selection/delete` | none | the selected box or note (B), else the selected nodes (an unbroken chain is bridged) or wire: G, L, B, S by follow |
| `selection/duplicate` | none | G, L, S: the copy beside the originals, selected |
| `selection/collapse` | none | G, L, B, S: a new subnet at the selection's centre, selected; a planner refusal says why |
| `selection/set` | `nodes` (paths in the current network) | S; refused when a path is missing or in another network |
| `fragment/paste` | `fragment` (parsed), `at: point` | G, L, S: pasted centred on `at`, selected |
| `node/add` | `nodeType`, `at: point`, `from?: output` | G, L, S, O closed: wired from `from` (an output of the current network) when given, else to the current node, or inserted into the selected wire |
| `box/create` | `at?: point` | B: a box around the selected nodes; with none, an empty box at `at` (the network's origin without it) |
| `note/create` | `at: point` | B, S: a note at `at`, selected |
| `item/set-text` | `id`, `text` | B, O closed: the title of a box or the text of a note of the current network |
| `parm/edit` | `path`, `parm`, `input: string \| boolean` | G: what the panel field holds, parsed for the parm's kind: a value of the kind, else an expression (in a string parm, text wholly in backticks; ADR 0028) |
| `parm/press` | `path`, `parm` (a button the node's type declares) | nothing: calls the host's `onParmPress({ path, parm })` (ADR 0026); no history entry, no notification; refused while a gesture runs and when there is no such button |
| `node/rename` | `path`, `name` | G, and L, B, S, N re-keyed by follow; an invalid name is refused |
| `flag/set` | `path`, `flag`, `value` | G |
| `wire/reorder` | `path`, `input`, `direction: "up" \| "down"` | G |
| `subnet/extract` | `path` | G, L, B, S: the children where the subnet was, selected |
| `graph/edit` | `commands` (core commands) | G as one transaction and one entry; L, B, S, N by follow |
| `layout/move` | `positions` (path → point) | L, and B as on the release of a node drag (nodes join or leave boxes) |
| `view/pan` | `by` (screen pixels) | N |
| `view/zoom` | `at: point`, `factor` | N |
| `view/frame` | `size` (element size, screen pixels) | N |
| `network/enter` | `path` | N, S, O closed |
| `network/up` | none | N, S (the subnet left), O closed |
| `network/go` | `path` | N, S, O closed |
| `overlay/tab-menu` | `at: point` (the pointer, or the middle of the view), `from?: output` (a dragged wire's start, in the current network) | O: the Tab menu, in place of what was open |
| `overlay/node-menu` | `path` (a node of the current network), `at: point` | O, S: the node's context menu; an unselected node becomes the only selected node, a selected one becomes current |
| `overlay/text-editor` | `target`: `{ type: "node-name", path }`, or a box or note `{ type: "box" \| "note", id }` of the current network | O: the in-place text editor; refused when the target is not in the current network |
| `overlay/close` | none | O: nothing open |

**Pointer.** `point` is in network coordinates; `modifiers` is `{ shift, alt, cmd }` (Cmd on macOS, Ctrl elsewhere). What is under the point is decided by the step from the scene. While a gesture runs only its step, its cancel and `view/pan`, `view/zoom`, `view/frame` are accepted; every other intent, and undo and redo, is refused.

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `pointer/down` | `point`, `modifiers`, `mode?: "knife" \| "wire-stroke"` (the held key) | start; one-shot on a click target (a flag, a box's toggle or swatch, a wire, Cmd on a node) | S; G at once for Alt on a node (the duplicate's copies); G for a flag; B for a toggle or swatch |
| `pointer/move` | `point`, `modifiers`, `time?` (ms, for the shake detector) | step; nothing without a gesture | L, B, S live, by drag kind (move, box select, box or note move or resize, wire, knife, stroke) |
| `pointer/up` | `point`, `modifiers` | complete: one entry from `before`; nothing without a gesture | G for a shake, a drop onto a wire, a wire drop, the knife, the wire stroke, an Alt+click dot; B for box membership |
| `pointer/double` | `point` | one-shot | N, S (enter the subnet) or O (text editor of a box title or note); nothing elsewhere |
| `pointer/context` | `point` | one-shot | O, S (node menu on a node; Tab menu on empty space, dropping a selected wire) |
| `gesture/cancel` | none | cancel: no entry; nothing without a gesture | the graph back, then positions, boxes, notes and selection from before the press |

Middle drag and Space+drag never reach `pointer/*`: the view turns them into `view/pan`.

**Parameter panel drags.** A slider or ladder drag is the editor store's gesture too (`gesture.drag` is `{ kind: "parm", path, parm }`), with the same ownership: while it runs every other intent but navigation, and undo and redo, is refused, and a pointer press is refused; a pointer move or release does nothing. Every step's `parm/set` goes to core at once (always live), so the graph changes during the drag; when to recompute is the application's choice. Esc, a pointer cancel or the window losing focus is `gesture/cancel`. A foreign change completes the drag as it is.

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `parm/drag-start` | `path`, `parm` | start; refused for a missing node or parm or one fixed at creation | none |
| `parm/drag-step` | `input: string` (the text of the value; an int is rounded as in its field) | step; nothing without a parm drag | G: `parm/set` at once (none for the value it holds) |
| `parm/drag-end` | none | complete: one entry back to the value before the start (none when nothing was set); nothing without a parm drag | none |

At most one overlay is open (`state.overlay`); opening one closes another. Overlay intents make no history entry and give `overlay:changed`. Following core's events closes an overlay whose node, box or note is gone and re-points a node menu or a name editor on a rename; navigating to another network closes it. The view draws the overlay and keeps only what its input holds (search, highlighted row, uncommitted text) and its screen rectangle, computed from the scene.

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
| `parm:changed` | `path`, `parm`, `value`, `previous` | `parm/set`, and `node/rename` / `node/reparent` once per parm whose references they rewrite (after `node:renamed`, with new paths, sorted by path then parm) |
| `flag:changed` | `path`, `flag`, `value` | `flag/set`, and `node/create` / `node/delete` / `node/reparent` when they move display (after `node:renamed`, with new paths); a display move emits one per affected node |
| `graph:replaced` | — | `store.replace` |

### Delivery

- Batched per transaction: each listener is called once per successful dispatch or replace, after the new graph is in place, with `{ events, graph, source: "dispatch" | "replace" }` (undo and redo are dispatches made by the editor, ADR 0013). A failed dispatch notifies nobody.
- Synchronous. A dispatch (or replace) from inside a listener applies at once and returns its result, but its batch is queued and delivered after every listener has seen the current batch, so all listeners see batches in the same order. A listener that throws aborts the rest of that delivery, including queued batches; the error reaches the outer caller and the graph change stays.

### Editor events

The editor store's notification `{ state, gesture, graph, events, message }` carries core's events of the change and then the editor's, computed by comparing the state before and after (`diffEditorStates`), the same comparison that builds the history entry:

| Event | When | Carries |
|---|---|---|
| `layout:changed` | nodes moved, got or lost a position | `paths` |
| `boxes:changed` | boxes, notes or memberships changed | `networks` |
| `network:changed` | another network became current | `network` |
| `view:changed` | pan or zoom in the current network | — |
| `selection:changed` | the selected nodes, wire, box or note changed | — |
| `overlay:changed` | a menu or in-place editor opened or closed | — |
| `history:changed` | whether undo or redo is possible changed (added by the editor store, not by the comparison) | — |
| `problems:changed` | the host supplied another list of problems with `setProblems` (added by the editor store; the state is unchanged) | — |

`message` is a text for the user, shown once: a refusal (no events, the state unchanged) or the note of an undo or redo that changed another network.

## MVP scope

- Core: model, commands and their inverses, events, JSON, traversals.
- Editor: Tab search, wiring, flags, subnets.
- ffmpeg adapter with ~15 nodes: input, output, scale, crop, trim, overlay, concat, fps, drawtext, amix, volume, split, transpose, hflip, vflip. Built so far: testsrc, input, output, transpose, hflip, vflip (stage 1); scale, crop, trim, fps, overlay, drawtext, sine, volume, and audio through input and output (stage 2).
- Expressions as parm values with parm references `(ch path)` ([ADR 0023](adr/0023-expressions-and-parm-references.md)): found, rewritten on rename, reparent, copy and paste, and validated by core; no adapter evaluates them yet (the ffmpeg compile reports `expression-unsupported`).
- Blocks with `node` parms ([ADR 0029](adr/0029-blocks-and-node-parms.md)): roles and checks in core, node tools and block areas in the editor, ffmpeg unrolling a loop. Decided, not built.
- Compile to `filter_complex`; the playground is a minimal Houdini-style editor (network view, Parameter panel, Tab menu) showing the compiled command, problems and JSON. No frame rendering (see ADR 0006).

Later: inline expand of subnets as an alternative view (prototype variant C, branch `prototype/subnet-navigation`), nested network boxes, digital assets (collapse to subnet + promote parms), the build123d adapter, with it an adapter that evaluates expressions and node references (Houdini spare inputs, [ADR 0023](adr/0023-expressions-and-parm-references.md) "Later").

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- None. Expression syntax was settled in [ADR 0023](adr/0023-expressions-and-parm-references.md) (built through #148; node references stay later).

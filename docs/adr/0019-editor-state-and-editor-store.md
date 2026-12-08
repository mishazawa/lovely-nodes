# 0019: Editor state model and editor store

Status: accepted 2026-12-07; built 2026-12-07 through the issues listed in [Editor: pure EditorState model and an editor store with events](https://github.com/mishazawa/lovely-nodes/issues/151) (#176 to #183). `ARCHITECTURE.md` ("editor", the intent catalog, the editor events) and `docs/editor/` describe the built code. One addition to "Public API": the editor store also has `getGraph()` (the current graph of core's store) and the read-only `types` it was made with, which is how the network view and the panel, given only `editorStore`, read the graph and the node types. Core's store itself is not reachable through the editor store; `mountEditor` returns it.

## Context

`mountNetworkView` (`packages/editor/src/network-view.ts`) holds the editor's state in 22 `let` variables inside one closure: positions, boxes and notes, navigation, selection, the gesture, what is open over the network. The pure functions around it (ADR 0007) decide single steps, but what one history entry is gets decided by hand in the DOM module: `history.dispatch` with a thunk for boxes, `history.record`, keyed `open` / `close` / `discard`, hand-built `layoutChange(...)` and `boxesChange(...)`, `if (gesture.drag !== null) return` in a dozen handlers. Following core's events depends on the order in which listeners subscribed. The Parameter panel reaches the selection through the network view. Nothing outside can ask the editor what is selected or tell it to do something without a DOM.

Two uses the developer named need more: an agent that drives the editor with data instead of a cursor, and a host application that embeds the editor and listens to it.

Settled in the map [Map: editor state model and editor store](https://github.com/mishazawa/lovely-nodes/issues/153); its closed tickets hold the reasoning and the rejected alternatives. A prototype (branch `prototype/editor-store-pipeline`) ran the pipeline on the hard cases; its review found three gaps that are requirements here (marked **R**).

## Decision

### Two stores

- Core's store stays the only holder of the graph (ADR 0003 and ADR 0013 stand). An **editor store** in `packages/editor` sits beside it, one per core store: `createEditorStore({ store, types, data?, shake? })`. It holds `state: EditorState`, `gesture: Gesture | null` and `history`.
- **The editor changes the graph only through the editor store.** Its dispatch runs a pure step, calls `store.dispatch` with the step's transaction, takes the events from the returned result, applies one pure follow function, builds the history entry and notifies its listeners once. It relies neither on listener order nor on when core delivers its batch.
- **Editor parts listen only to the editor store**, which passes core's events along, so no part sees the new graph with the old editor state.
- **A foreign `store.dispatch`** (a script, an agent, a test) is followed with the same pure function and notified; it is not written to the history, and existing entries stay. **R:** the editor store recognises its own batch once, by the dispatch it made, and a `replace` is never its own.
- **`editorStore.replace(graph, data)`** replaces the graph and the editor data, empties the selection and clears the history, in one notification; the screens stay mounted. On a foreign `store.replace` the editor store keeps the data of paths that still exist, empties the selection, goes to the root if the current subnet is gone, and clears the history.

### EditorState

One flat type. The saved part (the existing editor data) is a slice taken by a function.

| Field | What | Saved in the scene file | In the history |
|---|---|---|---|
| `layout` | node positions | yes | yes |
| `boxes` | network boxes, sticky notes, membership | yes | yes |
| `navigation` | current network and the view of each network | yes | no |
| `selection` | selected nodes or wire, current node | no | no |
| `selectedItem` | the selected box or note | no | no |
| `overlay` | what is open over the network (Tab menu, node menu, in-place text editor), at most one | no | no |

- **Navigation is one field, always fresh:** the current view is `navigation.views[navigation.network]`. A network with no view is framed on first show; the view passes its element size with the frame intent.
- **Every node of the graph has a position.** A pure auto-layout fills in the missing ones after any change; drawing only reads. Auto-placed positions are not history entries.
- **Not state:** the toast (a step returns a message, handed to listeners once); raw input (hover, last pointer, double-click memory, held keys, pan in progress), which stays in the DOM module and reaches steps as fields of an intent; the scene and the problems, which are derived. **R:** the scene is derived once per state, not inside every step.

### The gesture

- The gesture lives beside the state, one per editor, the Parameter panel's slider and ladder included.
- **Three phases.** *Before*: a snapshot taken at the press (positions, boxes and notes, selection), kept in the paths of the graph before the gesture and never followed. *In progress*: the state changes on every step and the graph may too (the copies of an Alt+drag duplicate, a slider's `parm/set`); the gesture remembers what it sent. *Complete*: the release makes one history entry from `before` to the current state plus what was sent.
- **Cancel** takes the graph back first, then puts `before` back; no entry.
- **The gesture owns the editor. R:** the editor store itself refuses every intent that is not the running gesture's step or its cancel; intents that change only navigation (pan, zoom, frame) are allowed.
- **A foreign graph change during a gesture completes it as it is:** what it has done becomes an entry, what it only planned is dropped. So a cancel can never be refused. A foreign `replace` drops the gesture.
- Pan and zoom are not gestures.

### History

- The history is part of the editor store: `undo`, `redo`, `canUndo`, `canRedo` are its methods. The pure model in `history.ts` stays; the `EditorHistory` object, `history.dispatch`, `history.record` and keyed entries (`open` / `close` / `discard`) go away.
- **The editor store builds the entry** from the gesture before and after a step: a gesture after the step means no entry yet; a gesture before and none after means one entry; no gesture either side means one entry for a one-shot step; a cancel makes none.
- **An entry holds the editor change by what it touched** (which nodes changed position; which boxes, notes and memberships changed), computed by one pure function comparing the state before and after. Undo and redo put back only that, and only for nodes that exist. Whole snapshots are rejected: they break undo after a foreign rename.
- Undo and redo are refused while a gesture runs. A new entry clears redo. The note shown when an undo changed another network becomes that step's message.
- **Refusals** (a transaction core rejects): a one-shot step leaves the state unchanged; a step inside a gesture is skipped; a refused release completes the gesture with what it has done; **a gesture never hangs**. Every refusal returns a message and logs the reason.

### Intents

What the user or an agent asks the editor to do is an **intent**: plain data, `editorStore.dispatch(intent)`. A function cannot cross a bridge to an agent; data can, and a test reads as a list of intents.

In the tables, Changes: G = graph, L = layout, B = boxes and notes, N = navigation, S = selection, O = overlay. Phase: the start, a step, the completion or the cancel of a gesture, or one-shot.

#### Conventions

- An intent is plain data with a `type` named `noun/verb`. Where an intent means exactly one core command with history, it has that command's name and fields (`node/rename`, `flag/set`); otherwise its own name.
- `point` is in network coordinates (the same as node positions). The DOM converts from the screen with the view in the state; sizes that are screen pixels say so.
- `modifiers` is `{ shift, alt, cmd }` (booleans).
- What is under a point is decided by the step from the scene, never by the DOM.
- Undo and redo are methods of the editor store, not intents. Copy is not an intent: the edge serializes the selection with a pure function and writes the clipboard. Cut is that write followed by `selection/delete`.

#### Pointer

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `pointer/down` | `point`, `modifiers`, `mode?: "knife" \| "wire-stroke"` | start (or one-shot for a click target such as a box toggle or swatch) | S; G at once for Alt on a node (duplicate); B for a toggle or swatch |
| `pointer/move` | `point`, `modifiers` | step | L, B, S live, by gesture kind (move, box select, item drag, wire, knife, stroke) |
| `pointer/up` | `point`, `modifiers` | complete | G for shake, drop onto a wire, wire drop, knife, stroke, Alt+click dot; B for box membership |
| `pointer/double` | `point` | one-shot | N, S (enter a subnet) or O (text editor of a box title or note) |
| `pointer/context` | `point` | one-shot | O, S (node menu on a node, Tab menu on empty space) |
| `gesture/cancel` | none | cancel | the gesture goes back to before |

`mode` carries the held key: the DOM knows the key is down, the step does not. Middle drag and Space+drag never reach `pointer/*`: the DOM turns them into `view/pan`.

#### Parameter panel

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `parm/edit` | `path`, `parm`, `input: string \| boolean` | one-shot | G |
| `parm/drag-start` | `path`, `parm` | start | none |
| `parm/drag-step` | `input: string` | step | G (always live) |
| `parm/drag-end` | none | complete | none |
| `node/rename` | `path`, `name` | one-shot | G; L, B, S, N re-keyed |
| `flag/set` | `path`, `flag`, `value` | one-shot | G |
| `wire/reorder` | `path`, `input`, `direction: "up" \| "down"` | one-shot | G |
| `subnet/extract` | `path` | one-shot | G, L, B, S |

Slider and ladder are the same three intents; Esc is `gesture/cancel`.

#### Selection, clipboard, creation

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `selection/all` | none | one-shot | S |
| `selection/delete` | none | one-shot | G, L, B, S (nodes, a wire, or one box or note) |
| `selection/duplicate` | none | one-shot | G, L, S |
| `selection/collapse` | none | one-shot | G, L, B, S |
| `fragment/paste` | `fragment` (parsed), `at: point` | one-shot | G, L, S |
| `node/add` | `nodeType`, `at: point` | one-shot | G, L, S; closes the overlay (wires to the selection or inserts into the selected wire) |
| `box/create` | none (around the selection) | one-shot | B, S |
| `note/create` | `at: point` | one-shot | B, S |
| `item/set-text` | `id`, `text` | one-shot | B; closes the overlay |

#### Navigation

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `view/pan` | `by` (screen pixels) | one-shot, allowed during a gesture | N |
| `view/zoom` | `at: point`, `factor` | one-shot, allowed during a gesture | N |
| `view/frame` | `size` (element size, screen pixels) | one-shot, allowed during a gesture | N |
| `network/enter` | `path` | one-shot | N, S; closes overlays |
| `network/up` | none | one-shot | N, S; closes overlays |
| `network/go` | `path` | one-shot | N, S; closes overlays |

#### Overlays

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `overlay/tab-menu` | `at: point` | one-shot | O |
| `overlay/node-menu` | `path`, `at: point` | one-shot | O, S |
| `overlay/text-editor` | `target` (a node's name, a box title or a note) | one-shot | O |
| `overlay/close` | none | one-shot | O |

The screen rectangle of an in-place editor is computed by the DOM from the scene; it is not in the intent.

#### Keymap actions → intents

`selectAll` → `selection/all`; `delete` → `selection/delete`; `cut` → clipboard write + `selection/delete`; `copy` → clipboard write; `paste` → clipboard read, then `fragment/paste`; `tabMenu` → `overlay/tab-menu`; `enter` → `network/enter` (the current node); `up` → `network/up`; `frame` → `view/frame`; `collapse` → `selection/collapse`; `networkBox` → `box/create`; `stickyNote` → `note/create`; `knife`, `wireStroke` → `mode` of the next `pointer/down`; `cancel` → `overlay/close` or `gesture/cancel`; `undo`, `redo` → the store's methods.

#### Without a pointer (for an agent and for tests)

| Intent | Fields | Phase | Changes |
|---|---|---|---|
| `graph/edit` | `commands` (core commands) | one-shot | G as one transaction and one history entry; L, B, S, N by follow |
| `layout/move` | `positions` (path → point) | one-shot | L, and B as on the release of a move (nodes join or leave boxes); one history entry |
| `selection/set` | `nodes` (paths in the current network) | one-shot | S; refused when a path is missing or in another network |

A foreign `store.dispatch` is followed but not recorded, so without `graph/edit` an agent's graph change could not be undone; positions and the selection live only in the editor and had no way in except emulating the mouse. Like every one-shot intent they are refused while a gesture owns the editor.

### Events

One notification per change: `{ state, gesture, graph, events, message }`. `events` is one list holding core's graph events and the editor's events as one union. `gesture === null` means committed. The editor store computes the editor events by comparing the state before and after, with the same comparison that builds the history entry, so no step can forget one.

| Event | When | Carries |
|---|---|---|
| `layout:changed` | nodes moved, got or lost a position | the paths |
| `boxes:changed` | boxes, notes or memberships changed | the networks |
| `network:changed` | another network became current | its path |
| `view:changed` | pan or zoom in the current network | nothing |
| `selection:changed` | the selection changed (nodes, wire, box or note) | nothing |
| `overlay:changed` | a menu or in-place editor opened or closed | nothing |
| `history:changed` | whether undo or redo is possible changed | nothing |

- A dispatch from inside a notification applies at once; its notification is queued and delivered after the current one, as in core's store.
- No throttling; one `subscribe(listener)`.
- A foreign change and a `replace` produce the same notification.

### Parameter panel

- The panel is a screen over the editor store: it reads the graph, `state.selection` and `gesture`, and dispatches intents. It no longer depends on the network view.
- **`parmUpdate` leaves the editor.** Sliders and the ladder write `parm/set` on every step. When to recompute is the application's choice: in its own "on release" mode it waits for `gesture === null`. This is Houdini's model (the value always changes; the mode controls the cook), and the library still ships no evaluation.

### Public API

- `createEditorStore({ store, types, data?, shake? })`; `mountNetworkView({ element, editorStore, keymap? })`; `mountParmPanel({ element, editorStore })`; and an assembly with no logic of its own, `mountEditor({ network, parms, graph | store, types, data?, keymap?, shake? })` → `{ store, editorStore, destroy }`.
- The editor store: `getState`, `getGesture`, `getData`, `dispatch`, `undo`, `redo`, `canUndo`, `canRedo`, `replace`, `subscribe`, `destroy`; added when built: `getGraph` and the read-only `types` (see Status).
- The network view keeps `destroy()` and `frameAll()` (framing needs the element size); the panel keeps `destroy()`.
- **Two entry points.** `@lovely-nodes/editor`: the assembly, the building blocks, the types, scene file load and save, the texts shown to the user. `@lovely-nodes/editor/internals`: the pure planners, gesture steps, scene and drawing, with no stability promise.

### What the viewer shows

An application's viewer follows the display flag of the **current network**: inside a subnet it shows that subnet's display node, whether or not the subnet has a `subnet_output` (which only decides what the subnet gives to the outside). The application reads the current network from the editor state, takes its display node as the compile target, and recomputes on `network:changed` and `flag:changed`.

## Consequences

- **The public API of `@lovely-nodes/editor` changes.** The published `0.1.0` has no users yet, so the change lands issue by issue with no staged release; each issue adds its line to `CHANGELOG.md`. What changes: `createEditorHistory` is gone; `mountNetworkView` and `mountParmPanel` take an `editorStore` instead of `store`, `history`, `types`, `layout`, `navigation`, `boxes`, `selection`, `onExtractSubnet`; `getLayout`, `getBoxes`, `getView`, `getNavigation`, `getSelection`, `onSelectionChange` are read from the state; `goToNetwork`, `collapseSelection`, `extractSubnet` become intents; `parmUpdate`, `setParmUpdate`, `getParmUpdate` are removed; the pure pieces move to `/internals`.
- **Behaviour is unchanged, with two recorded exceptions.** In an application's "on release" mode the graph now changes while a slider is dragged (still one entry, same cancel). Refusals that were silent (paste, create, panel edit, gesture) now show a toast.
- Positions of nodes in networks not yet visited reach the scene file earlier than before; the format is unchanged.
- **ADR 0013 is amended:** the editor still owns the one history, which is now part of the editor store and built by it. **ADR 0007 is amended:** the DOM modules turn input into intents, draw the scene and keep raw input; they decide nothing about state, history or ownership.
- An agent can drive the editor headless: `createEditorStore` with no screens, intents in, notifications out, plain JSON both ways. The bridge itself (MCP, WebSocket) is not part of this decision.
- A second network view over one graph is not supported by this model (one current network, one selection per editor store).
- **Docs that change with the code:** `ARCHITECTURE.md` ("editor": the rules above, the sentence counting selection as editor data, the intent catalog next to the command catalog, the editor events next to the event catalog, the viewer rule under "editor" and "ffmpeg compile"); `docs/editor/history.md` (entries by what they touched, three phases instead of merged entries, sliders always live); `network-view.md` (state in the editor store, intents instead of gesture functions wired by the view, auto-layout in the store, persistence from notifications); `selection.md` (selection in the state, copy at the edge, `selection/set`); `gestures.md` (phases, ownership, refusals, the ladder without `parmUpdate`); `keymap.md` (keymap actions → intents); `subnets.md` and `boxes-notes-dots.md` (the undo note as a message, entries); `docs/guides/writing-an-adapter.md` (the mounting example).

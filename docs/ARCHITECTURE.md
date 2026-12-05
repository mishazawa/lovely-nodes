# Architecture

Single source of truth for layers, module responsibilities, data model, the command and event catalog, and dependency rules. A change that shifts any of this updates this file and adds an ADR in `docs/adr/` in the same change.

## What this is

A TypeScript library for building node-graph editors that feel like Houdini's network editor (web first):
- Tab menu with fuzzy search; creates the node under the cursor, wired to the selection.
- Fast wiring: drop a node onto a wire to insert it, cut wires with a drag gesture, shake a node to disconnect it.
- Node flags: bypass, display, template, lock.
- Subnets addressed by paths (`/video/rotate1`), with dive-in/out navigation and breadcrumbs.
- Network boxes, sticky notes, dots for wire routing.
- Params live in a separate Parameter panel, so nodes on the canvas stay small.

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

- **Graph model**: nodes, wires, subnets, paths, flags, params. Leave room for expressions in the param data model (later: `ch("../box1/sizey")`-style references).
- **Commands** are the only way to mutate the graph. Pure: `applyCommand(graph, command) → { graph, inverse, events }`. One user gesture = one transaction = one undo entry.
- **Events**: structural (`node:created`, `wire:connected`, `flag:changed`, `param:changed`, ...).
- **Store**: the one stateful edge in core — holds the current graph, applies commands, keeps undo history, dispatches events.
- **Node type registry**: node types are data (schema of inputs, outputs, params, port types). Adapters register them, often generated from an external source (`ffmpeg -h filter=<name>`, Python introspection of build123d).
- **Serialization**: versioned JSON. This format is the contract between programs (agents and other apps read and write it directly); changes are versioned and older versions must still load.
- **Traversals**: topological sort, downstream sets, dirty propagation (marking only, never evaluating).
- **Rewrite passes**: core supplies subgraph pattern matching and replacement; adapters supply the rules.

Core works with no UI: a script or agent builds a graph through commands and saves the JSON.

### Data model

Vocabulary is defined in [CONTEXT.md](../CONTEXT.md). Rationale: [ADR 0003](adr/0003-nodes-addressed-by-path.md).

- **Identity is the path.** A node is identified by its path (`/video/rotate1`); there are no hidden ids. The root network is `/`.
- **Flat, keyed by path.** The graph holds a flat table of nodes keyed by path, and a flat collection of wires. A subnet is a node whose children live at paths below it.
- **Rename re-keys.** Renaming a node re-keys it and every descendant, and rewrites every wire that refers to those paths, inside one command, so its inverse restores all of it.
- **Names.** Letters, digits and `_`; not starting with a digit; unique among siblings. A new node is named from its type plus the lowest free number (`transpose1`). An explicit name that is taken (on create or rename) gets the lowest free numeric suffix instead of being rejected; the command result and event carry the name actually used.
- **Node type reference.** `namespace::name::vN`, e.g. `ffmpeg::transpose::v1`; the namespace is the adapter. A node type declares its inputs, outputs (each with an optional display label) and params with defaults. Handling nodes of an older type version belongs to the JSON format decision.
- **Ports by index.** Inputs and outputs are numbered from 0. An input takes at most one wire; an output can feed many. A wire is `{ from: { node: Path, output: number }, to: { node: Path, input: number } }` and is identified by its `to` end. Both ends are in the same network. A node type may later declare a variadic input (an ordered list of wires, identified by an extra index); not built in stage 1.
- **Params.** A node stores every param its type declares, filled from the defaults at creation, so changing a type's defaults never changes saved graphs. Stage 1 `ParamValue = number | string | boolean`; expressions arrive later as an added object form (`{ expr: string }`).
- **Flags.** `flags: { display?: true; bypass?: true }`; missing means off, and new flags are added the same way without a format migration. Display is exclusive within a network: setting it clears it on the siblings in the same command.
- **No UI data in core.** Position, color, shape and other cosmetics are owned by the editor, which keeps its own table in step by following core's rename and delete events. A graph saved by core carries no layout, and core's undo does not cover moving nodes.
- **Port types (hybrid).** Every port declares a type, a string the adapter defines (`video`, `audio`; later `Part`, `Sketch`, …); core compares strings and gives them no meaning. An output produces exactly one type; an input declares the set it accepts, where `*` accepts anything. Types never block an edit: `connect` and loading always succeed regardless of type. Types serve the UI (wire colour, Tab-menu filtering, port choice on drop-onto-wire) and `validate`. Rationale: [ADR 0004](adr/0004-hybrid-port-typing.md).
- **Validation.** `validate(graph)` is a pure function returning problems attached to node paths: type mismatches on wires, and a bypassed node whose input 0 and output 0 types differ. A compile fails only on problems in the compile target and its upstream nodes; problems in other branches do not block it. No generic ("same as input N") port types in stage 1: ffmpeg keeps `split` and `asplit` as separate node types.
- **Subnets in stage 1.** Paths and the flat table support nesting; there are no subnet commands, and how a subnet's ports reach its inner network is undecided.

## editor

Canvas2D network view, DOM Parameter panel generated from param schemas, Tab search, keymap as config (Houdini-like defaults), and a viewer slot driven by the display flag. Talks to core **only through commands and events**.

## adapters

Own all domain knowledge: node types, port types, compile/evaluate strategy, rewrite rules.
1. **ffmpeg** (built first): compiles a graph into an ffmpeg `-filter_complex` command. Compiling is pure and browser-safe; ffmpeg itself runs only in the adapter's local integration tests (Node `child_process`), never in the playground. Sources are `lavfi` generators (a generator node type such as `ffmpeg::testsrc::v1`); a file `input` node only compiles to `-i <file>`. Rationale: [ADR 0006](adr/0006-ffmpeg-runs-only-in-local-tests.md).
2. **build123d** (later, but core is designed for it from day one): evaluates node by node in a Python backend with caching; the display flag shows the node's shape in a 3D viewer.

### Reference case: transform fusion (ffmpeg)

`transpose`, `hflip`, `vflip` form the dihedral group D4: any chain collapses to one of 8 states, each expressible as 0–2 filters. The pass multiplies 2×2 matrices along the chain and emits the minimal filter.
- Known identities: `transpose=1,hflip,transpose=1` ≡ `hflip`; `transpose=1,hflip,transpose=2` ≡ `vflip`.
- Fuse only linear chains whose intermediate outputs have no other consumers.
- Compile per target: a display flag on a mid-chain node compiles the graph up to that node.
- `scale` after `transpose` refers to rotated dimensions, so a pass that moves past a `scale` must recompute its params.
- Test: frame md5 of fused output equals unfused (`ffmpeg ... -f md5 -`).

The same pass infrastructure later serves build123d (a chain of Rotate/Move collapses into one `Location`).

## Serialization (JSON format v1)

Rationale: [ADR 0005](adr/0005-json-format-v1.md).

```json
{
  "format": "lovely-nodes",
  "version": 1,
  "nodes": {
    "/in1":     { "type": "ffmpeg::input::v1",     "params": { "file": "a.mp4" } },
    "/rotate1": { "type": "ffmpeg::transpose::v1", "params": { "dir": 1 }, "flags": { "display": true } }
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
- **Load rejects** (nothing loaded): not JSON; wrong `format`; unknown `version`; malformed structure (missing fields, wrong primitive kinds, bad path syntax); a node whose parent path does not exist; two wires into one input; a wire to a missing node.
- **Load accepts, `validate` reports a problem**: unknown node type (the node is kept as-is with its raw params, so it survives load → save; compiling through it fails); port index out of range; port type mismatch; params the type does not declare (kept).
- **Missing data is filled**: params missing from the file get the type's defaults on load (so agents may write minimal JSON); missing `flags` means all off.

## Command catalog

Commands are a discriminated union on `type`. Stage 1:

| Command | Payload | Effect | Inverse |
|---|---|---|---|
| `node/create` | `type`, `parent` (network path), `name?`, `params?`, `flags?` | auto-names or suffixes the name; fills every param from the type's defaults | `node/delete` of the path actually created |
| `node/delete` | `path` | also removes every wire touching the node | `node/create` with the same type, parent, name, params and flags, then `wire/connect` for each removed wire |
| `node/rename` | `path`, `name` | re-keys the node and its descendants, rewrites wires; suffixes a taken name | `node/rename` back (the old name is free) |
| `wire/connect` | `from { node, output }`, `to { node, input }` | an occupied input is replaced, as in Houdini | `wire/disconnect`, or `wire/connect` of the replaced wire |
| `wire/disconnect` | `to { node, input }` | | `wire/connect` of the removed wire |
| `param/set` | `path`, `param`, `value` | | `param/set` with the old value |
| `flag/set` | `path`, `flag`, `value: boolean` | setting display clears it on the siblings | `flag/set` with the old value (for display, set it back on the previous holder) |

The catalog is closed under inversion: every inverse is built from these same commands. Editor gestures (insert onto a wire, shake to disconnect) are transactions of these commands, not commands of their own.

### Applying commands

- `applyCommand(graph, command, types)` and `applyTransaction(graph, commands, types)` are pure (`types` is the immutable node type registry, needed to check types and fill param defaults) and return `{ ok: true, graph, inverse: Command[], events } | { ok: false, error }`. They never throw on a bad command.
- A transaction is all-or-nothing: commands apply in order; if one fails, the result is that error and the original graph is untouched, with no events. Its inverse is the commands' inverses concatenated in reverse order.
- Errors are a discriminated union: path not found, parent is not a network, unknown node type, port index out of range, undeclared param or wrong value kind, malformed name. A port type mismatch is not an error ([ADR 0004](adr/0004-hybrid-port-typing.md)).
- Invariant, tested for every command: applying a command and then its inverse returns the original graph.

### Store and undo

- The store holds the current graph and an undo and a redo stack of transactions. `dispatch(commands)` applies one transaction and pushes one undo entry; a new dispatch clears the redo stack. No size limit in stage 1.
- Undo applies the entry's inverse as a transaction (so it emits ordinary events) and pushes the original onto the redo stack; redo is symmetric.

API:

```ts
createStore({ graph, types })
store.getGraph()
store.dispatch(commands)        // → transaction result (ok or error)
store.undo(); store.redo()      // → false when there is nothing to undo/redo
store.canUndo(); store.canRedo()
store.subscribe(listener)       // → unsubscribe
store.replace(graph)            // e.g. after loading a file: clears history, emits graph:replaced
```

## Event catalog

Events are past-tense facts, discriminated on `type` with a colon (`node:created`); commands use a slash (`node/create`). One command can emit several events. Each event carries enough to update a view without reading the graph.

| Event | Payload | Emitted by |
|---|---|---|
| `node:created` | `path`, `type` | `node/create` |
| `node:deleted` | `path` | `node/delete`, after a `wire:disconnected` for each of its wires |
| `node:renamed` | `renames: { from, to }[]` (the node and every descendant) | `node/rename`; rewritten wires get no events of their own |
| `wire:connected` | `from`, `to` | `wire/connect` |
| `wire:disconnected` | `from`, `to` | `wire/disconnect`; `wire/connect` replacing a wire; `node/delete` |
| `param:changed` | `path`, `param`, `value`, `previous` | `param/set` |
| `flag:changed` | `path`, `flag`, `value` | `flag/set`; a display move emits one per affected node |
| `graph:replaced` | — | `store.replace` |

### Delivery

- Batched per transaction: each listener is called once per successful dispatch, undo or redo, after the new graph is in place, with `{ events, graph, source: "dispatch" | "undo" | "redo" | "replace" }`. A failed dispatch notifies nobody.
- Synchronous. A dispatch from inside a listener is queued and runs after every listener has seen the current batch, so all listeners see batches in the same order.

## MVP scope

- Core: model, commands, undo, events, JSON, traversals.
- Editor: Tab search, wiring, flags, subnets.
- ffmpeg adapter with ~15 nodes: input, output, scale, crop, trim, overlay, concat, fps, drawtext, amix, volume, split, transpose, hflip, vflip.
- Compile to `filter_complex`; the playground shows the graph JSON and the compiled command, with a minimal non-canvas UI to create nodes, edit params and toggle flags. No frame rendering (see ADR 0006).

Later: network boxes, sticky notes, dots, digital assets (collapse to subnet + promote params), the build123d adapter, the expression system.

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- Port typing: strict or optional per domain (ffmpeg: video/audio; build123d: Part/Sketch/Curve/Location).
- Renderer: Canvas2D now, WebGL if node counts demand it.
- ffmpeg execution host: local server/CLI or ffmpeg.wasm.
- Expression syntax.

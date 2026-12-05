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
| `packages/adapter-ffmpeg` | ffmpeg domain | `core` | Node (running ffmpeg) |
| `playground` | Vite test pages per scenario | any | browser |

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

## editor

Canvas2D network view, DOM Parameter panel generated from param schemas, Tab search, keymap as config (Houdini-like defaults), and a viewer slot driven by the display flag. Talks to core **only through commands and events**.

## adapters

Own all domain knowledge: node types, port types, compile/evaluate strategy, rewrite rules.
1. **ffmpeg** (built first): compiles a graph into an ffmpeg `-filter_complex` command.
2. **build123d** (later, but core is designed for it from day one): evaluates node by node in a Python backend with caching; the display flag shows the node's shape in a 3D viewer.

### Reference case: transform fusion (ffmpeg)

`transpose`, `hflip`, `vflip` form the dihedral group D4: any chain collapses to one of 8 states, each expressible as 0–2 filters. The pass multiplies 2×2 matrices along the chain and emits the minimal filter.
- Known identities: `transpose=1,hflip,transpose=1` ≡ `hflip`; `transpose=1,hflip,transpose=2` ≡ `vflip`.
- Fuse only linear chains whose intermediate outputs have no other consumers.
- Compile per target: a display flag on a mid-chain node compiles the graph up to that node.
- `scale` after `transpose` refers to rotated dimensions, so a pass that moves past a `scale` must recompute its params.
- Test: frame md5 of fused output equals unfused (`ffmpeg ... -f md5 -`).

The same pass infrastructure later serves build123d (a chain of Rotate/Move collapses into one `Location`).

## Command catalog

_None yet. Each command: `type` (e.g. `node/create`), payload, inverse, events emitted._

## Event catalog

_None yet. Each event: `type`, payload, which commands emit it._

## MVP scope

- Core: model, commands, undo, events, JSON, traversals.
- Editor: Tab search, wiring, flags, subnets.
- ffmpeg adapter with ~15 nodes: input, output, scale, crop, trim, overlay, concat, fps, drawtext, amix, volume, split, transpose, hflip, vflip.
- Compile to `filter_complex`, plus a display-flag preview that renders one frame.

Later: network boxes, sticky notes, dots, digital assets (collapse to subnet + promote params), the build123d adapter, the expression system.

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- Port typing: strict or optional per domain (ffmpeg: video/audio; build123d: Part/Sketch/Curve/Location).
- Renderer: Canvas2D now, WebGL if node counts demand it.
- ffmpeg execution host: local server/CLI or ffmpeg.wasm.
- Expression syntax.

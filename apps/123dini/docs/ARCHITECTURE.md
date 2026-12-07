# Architecture

Single source of truth for layers, the data model and dependency rules. A change that shifts any of this updates this file and adds an ADR in `docs/adr/` in the same change. Vocabulary: [CONTEXT.md](../CONTEXT.md). Founding decisions: [ADR 0001](adr/0001-foundations.md); the snippet language: [ADR 0002](adr/0002-snippet-language.md); attribute types: [ADR 0003](adr/0003-attribute-types.md); node type names: [ADR 0004](adr/0004-node-type-names.md).

## What this is

A browser application for procedural polygon modeling, in the style of Houdini's SOPs: the user builds a network of nodes in a node editor, each node is an operation on geometry, and the viewport shows the geometry of the display node. Modeling only: no simulations, no volumes, no sculpting.

lovely-nodes supplies the graph model (`@lovely-nodes/core`) and the network editor and Parameter panel (`@lovely-nodes/editor`). It knows nothing about geometry; this repo adds everything that does.

## Layers

One package; each layer is a folder under `src/` whose public API is its `index.ts`.

| Layer | Holds | May import | Platform |
|---|---|---|---|
| `geometry` | the geometry tables, attributes, groups; pure builders and readers | nothing | standard JS |
| `snippet` | the snippet language (VEX-compatible): preprocessor, parser, checker, code generator, runtime, function table | `geometry` | standard JS |
| `operations` | one pure function per operation, declared next to its node type data | `geometry`, `snippet` | standard JS |
| `cook` | which nodes to compute, in what order, and the per-node cache; evaluates parm expressions | `geometry`, `operations`, `snippet`, `@lovely-nodes/core` | standard JS |
| `adapter` | turns operation declarations into lovely-nodes node types and the registry | `geometry`, `operations`, `@lovely-nodes/core` | standard JS |
| `viewport` | WebGL2 drawing of a geometry, camera, orbit control, picking | `geometry`, `twgl.js`, `gl-matrix` | DOM, WebGL2 |
| `app` | the page: mounts the editor, viewport and spreadsheet and wires them together | every layer, `@lovely-nodes/core`, `@lovely-nodes/editor` | DOM |

Rules:
- **geometry, snippet, operations, cook and adapter have no DOM and no WebGL.** They run in Node, which is where their tests run. `tsconfig.headless.json` checks them with lib `ES2022` only (`npm run typecheck`).
- A layer imports another only through its `index.ts`, and only the ones listed above. `src/layers.test.ts` enforces both on import statements.
- **operations know nothing about the graph or the UI.** They see geometries and parm values, never paths, wires, nodes or lovely-nodes types.
- **viewport knows nothing about the graph.** It draws the geometry it is given.
- lovely-nodes is used only through its public entry points, never `@lovely-nodes/editor/internals`, and is never changed from this repo.
- Hot loops stay in geometry and operations, over flat typed arrays, so they can later move to C or WebAssembly without a change to the data layout.

```
app ──► viewport ──► geometry
 │                      ▲
 ├──► cook ──► operations ┤
 │     │  └──► snippet ◄──┤ (operations → snippet → geometry)
 │     │                  │
 ├──► adapter ──► operations
 │     │
 └──► @lovely-nodes/editor ──► @lovely-nodes/core ◄── cook, adapter
```

## Data model: geometry

As in Houdini, geometry is four tables:

| Table | One row per | Built-in columns |
|---|---|---|
| points | position in space | `P` (vector) |
| vertices | corner of a primitive | the point it refers to |
| primitives | polygon | the range of its vertices |
| detail | the whole geometry (exactly one row) | none |

- **Topology is two integer columns.** `vertexPoint: Int32Array` (one entry per vertex: its point) and `primStart: Int32Array` (one entry per primitive plus one: the primitive's vertices are `primStart[i] .. primStart[i+1]-1`, contiguous, in winding order). A polygon may have any number of sides, so this is a CSR-style offset array, not a fixed stride. Several vertices may refer to one point; that is how polygons share corners.
- **An attribute is a typed column on one table** ([ADR 0003](adr/0003-attribute-types.md)). Types: `float` (1 float), `vector2` (2), `vector` (3), `vector4` (4), `matrix2` (4), `matrix3` (9), `matrix` (16), `int`, `string`. Columns are flat typed arrays: `Float32Array` for the float types (a column holds `size × rows` values, interleaved, e.g. `xyz xyz …`), `Int32Array` for `int`. Array and dict attributes come later. A `string` column is an `Int32Array` of indices into a per-attribute table of unique strings, so it is flat too. Every attribute carries a default used for new rows.
- **A group is a boolean column** on points, vertices or primitives: a `Uint8Array` of 0 and 1, one entry per row. Groups have their own namespace per table, separate from attributes.
- `P` is a point attribute of type `vector` and always exists, even on empty geometry.
- **Geometry is immutable by convention.** JavaScript cannot freeze a typed array, so the rule is in the code style: an operation allocates every column it changes and shares every column it does not. Tests check that inputs are unchanged.

## Operations

- An operation is a pure function: `(inputs, parms) → { geometry, problems, log }`. `inputs` holds one geometry per input index, `undefined` where an input is not connected (the cook never runs an operation whose required inputs are missing). `problems` are data (`severity`, `message`, and for snippet problems a source `range`); `log` is printed text (a wrangle's `printf`). It never mutates its inputs, never throws (it clamps or reports), and knows nothing of the graph. Types: `src/operations/declaration.ts`.
- **Node types are declared once, next to the operation**, as plain data in the operation's file: name, label, description, aliases, inputs (count, labels, which are required, an optional multi-input such as Merge's), parms (name, label, kind, default, range, menu, help). The adapter turns that declaration into a lovely-nodes `NodeType` and registers it; nothing else restates inputs, parms or defaults.
- Parms arrive as plain values (number, string, boolean), already filled with defaults by lovely-nodes; the cook has already evaluated any parm expression (see Cook). Vector parms (`t`, `r`, `s`) are three float parms until lovely-nodes has parm tuples (see Open decisions).

## Cook

- The cook computes the geometry of one target: the **display node of the current network** (the network the editor is in, `state.navigation.network`). Inside a subnet that is the subnet's display node, whether or not the subnet has a subnet output, as lovely-nodes ADR 0019 "What the viewer shows" prescribes.
- From the target it walks upstream through wires with lovely-nodes core's traversal helpers (`effectiveSource` looks through bypass, dots and subnet boundaries), computing inputs before the node that reads them.
- **A cache per node** keeps the last result with what it was computed from. A node is recomputed only when it changed (its type or parms; lovely-nodes graphs are immutable with structural sharing, so an unchanged node is the same object) or when the result of one of its inputs changed. Everything else is a cache hit. Entries of deleted nodes are dropped; a rename re-keys them.
- The cook is pure apart from its cache, which is a value passed in and returned (`cook(graph, target, cache, operationOf) → { geometry, node, cache, problems, logs }`); the app holds it. `operationOf` maps a node type reference to its operation; the app passes the adapter's, since cook does not import adapter.
- The cache is keyed on the node object itself plus the identity of its input geometries: an unchanged node is the same object between graphs, and a rename keeps the object, so renamed nodes keep their entries for free. Entries of nodes no longer in the graph are dropped on every cook.
- **Parm expressions** (not built yet: a parm value that is not a plain number, string or boolean is a problem "expressions are not supported yet" on its node). A parm value may be `{ expr }` (lovely-nodes ADR 0023). Before running an operation the cook substitutes each `(ch path)` with the referenced parm's evaluated value (core's substitution helper), evaluates the text as a snippet-language expression and coerces it to the parm's kind, so operations only ever see plain values. Broken references and cycles are problems on the node.
- A problem (missing required input, an operation's error) is data tied to a node path, so the editor can mark the node and the app can say what went wrong.
- The app recomputes on the editor store's notifications that change the graph or the current network (`network:changed`, graph events). During a parm slider drag lovely-nodes sets the parm on every step; whether to cook live or on release is the app's choice.

## Snippet language

[ADR 0002](adr/0002-snippet-language.md); build plan: [plans/vex-core.md](plans/vex-core.md).
- A VEX-compatible language for SOP snippets, compiled to one JavaScript function per snippet (`new Function`, cached by source and binding signature). Pipeline: preprocessor → lexer → parser (AST of plain objects) → checker (types, implicit casts, overloads, attribute bindings) → code generator.
- The function table is separate from the core; the core ships constructors and casts, `len`, `printf` and the `ch` family, the library is added entry by entry.
- **Wrangle**: runs a snippet over points, vertices, primitives or detail. `@name` reads the current element of the input and writes the current element of the output; reads never see other elements' writes. Attributes written are allocated in the output, the rest are shared. Writing a missing attribute creates it on the run-over class. Geometry-changing library functions (`addpoint`, `removeprim`, …) queue edits applied after the loop.
- `ch("name")` in a snippet reads the node's own parms; references to other nodes are parm expressions, which lovely-nodes keeps right on rename.
- Compile problems carry source ranges and become cook problems of the node; the node then outputs its input unchanged.

## Adapter

- Maps each operation declaration to a lovely-nodes `NodeType` with reference `sop::<name>::v1` and port type `geometry` ([ADR 0004](adr/0004-node-type-names.md), provisional), and builds the registry together with lovely-nodes' `coreNodeTypes` (subnets, dots).
- Maps a node type reference back to its operation for the cook.
- Generates the node reference page `docs/nodes/sop.md` from the declarations (`nodeReferenceMarkdown`), kept current by a file-snapshot test (`src/adapter/registry.test.ts`), as lovely-nodes' adapter guide describes.

## Viewport

- WebGL2 through twgl.js; matrices and vectors with gl-matrix. No scene graph: the viewport draws one geometry.
- Pure parts, tested headless: geometry → GPU buffers (fan-triangulated faces of convex polygons first, an edge list for wireframe), camera math, the orbit control's state update from pointer deltas, picking rays.
- Edge parts: the canvas, the WebGL context, pointer events, the draw loop.
- Draws the mesh shaded with its edges on top. Picking (faces first) comes after the first slice.

## App

- `index.html` lays out the viewport, the network view, the Parameter panel and the spreadsheet; `src/app/main.ts` mounts them.
- Holds the cook cache and the current geometry, subscribes to the editor store, cooks, hands the result to the viewport and the spreadsheet.
- The spreadsheet shows one table (points first, a switcher for vertices, primitives and detail) of the cooked geometry: one row per element (capped at 1000 rows), one column per attribute component, one per group. For now it shows the display node of the current network (see Open decisions). Beside it a problems panel lists the cook's problems (node path, `line:column` for snippet problems) and the `printf` log.
- Until the viewport exists, the page is the network view, the Parameter panel, the spreadsheet and the problems panel.

## The first slice (next)

A thin slice end to end: five nodes (box, grid, transform, merge, copy to points) and a test geometry node, the cook with its cache, a viewport that orbits and shows the mesh with its edges, a spreadsheet of the selected node's points. After it: polyextrude, groups, and picking faces in the viewport, to test the data structure on real modeling.

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- Vector parms: three float parms each, or ask lovely-nodes for parm tuples (`size: 3`), which its data model already anticipates.
- Primitive kinds beyond closed polygons: open polylines (Houdini's open polygons) now or later.
- How to compute normals for display: per face on the fly in the viewport, or an `N` attribute written by operations.
- Which node the spreadsheet shows: the selected node (cooked on demand, cache shared with the display cook) or the display node. The first slice shows the display node.
- Live or on-release cooking during parm drags. The first slice cooks live.
- How the network view marks a node with a cook problem: lovely-nodes' editor marks only `validate` problems and has no public way to add ours; that is a request to lovely-nodes.

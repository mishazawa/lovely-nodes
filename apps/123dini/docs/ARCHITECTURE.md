# Architecture

Single source of truth for layers, the data model and dependency rules. A change that shifts any of this updates this file and adds an ADR in `docs/adr/` in the same change. Vocabulary: [CONTEXT.md](../CONTEXT.md). Founding decisions: [ADR 0001](adr/0001-foundations.md); the snippet language: [ADR 0002](adr/0002-snippet-language.md); attribute types: [ADR 0003](adr/0003-attribute-types.md); node type names: [ADR 0004](adr/0004-node-type-names.md); the function library: [ADR 0005](adr/0005-function-library.md).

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
| `cook` | which nodes to compute, in what order, and the per-node cache; evaluates parm expressions (ADR 0002) | `geometry`, `operations`, `snippet`, `@lovely-nodes/core` | standard JS |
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
- **Node types are declared once, next to the operation**, as plain data in the operation's file: name, label, description, aliases, inputs (a fixed list in order, each with a label and whether it is required; required inputs come first), parms (name, label, kind `int` / `float` / `string` / `toggle` / `menu`, default, help, and optionally a soft range, menu items, and `multiline` for a string that holds code). The adapter turns that declaration into a lovely-nodes `NodeType` and registers it; nothing else restates inputs, parms or defaults.
- Parms arrive as plain values (number, string, boolean), every declared parm present. lovely-nodes stores every declared parm from a node's creation and fills missing ones from the type's defaults when it loads a graph; the cook (`nodeParms`, `src/cook/parms.ts`) fills any still missing from the declaration's default (a hand-built graph) and evaluates parm expressions first (see Cook), so an operation never sees one. Vector parms (`t`, `r`, `s`) are three float parms until lovely-nodes has parm tuples (see Open decisions).

## Cook

- The cook computes the geometry of one target: the **display node of the current network** (the network the editor is in, `state.navigation.network`). Inside a subnet that is the subnet's display node, whether or not the subnet has a subnet output, as lovely-nodes ADR 0019 "What the viewer shows" prescribes.
- From the target it walks upstream through wires with lovely-nodes core's traversal helpers (`effectiveSource` looks through bypass, dots and subnet boundaries), computing inputs before the node that reads them.
- **A cache per node** keeps the last result with what it was computed from. A node is recomputed only when it changed (its type or parms; lovely-nodes graphs are immutable with structural sharing, so an unchanged node is the same object) or when the result of one of its inputs changed. Everything else is a cache hit.
- The cook is pure apart from its cache, which is a value passed in and returned (`cook(graph, target, cache, operationOf) → { geometry, node, cache, problems, logs }`); the app holds it. `operationOf` maps a node type reference to its operation; the app passes the adapter's, since cook does not import adapter.
- The cache is keyed on the node object itself plus the identity of its input geometries and its evaluated parm values (an expression may read another node's parm, which changes this node's values without changing its object): an unchanged node is the same object between graphs, and a rename keeps the object, so renamed nodes keep their entries for free. Entries of nodes no longer in the graph are dropped on every cook.
- **Parm expressions** (ADR 0002; `src/cook/parmValues.ts`). A parm value may be `{ expr }` (lovely-nodes ADR 0023). Before running an operation the cook substitutes each `(ch path)` with the referenced parm's value (core's `substituteReferences`; the path resolved from the holding node with `resolveReferencePath`), written as a literal of the snippet language: a number as a float, as Houdini's `ch()` gives, a toggle as 0.0 or 1.0, a string or menu token as a string literal. The referenced parm is evaluated the same way first, converted to its own kind; a parm the node does not hold takes its declaration's default. The text is then evaluated by the snippet layer's `evaluateExpression` (one expression, giving an int, a float or a string; no `@` attributes and no `ch()`) and converted to the parm's kind (an int truncates, a toggle is on for non-zero, a string takes a number's digits, a menu takes a token or an item index). Operations only ever see plain values. A broken reference, a cycle, or an expression that does not compile is a problem on the node, which then outputs its first input. One evaluator per cook remembers every parm it evaluated.
- A problem (missing required input, an operation's error) is data tied to a node path, so the editor can mark the node and the app can say what went wrong.
- The app recomputes on the editor store's notifications that change the graph or the current network (`network:changed`, graph events). During a parm slider drag lovely-nodes sets the parm on every step; whether to cook live or on release is the app's choice.

## Snippet language

[ADR 0002](adr/0002-snippet-language.md); build plan: [plans/vex-core.md](plans/vex-core.md).
- A VEX-compatible language for SOP snippets, compiled to one JavaScript function per snippet (`new Function`, cached by source and binding signature). Pipeline: preprocessor → lexer → parser (AST of plain objects) → checker (types, implicit casts, overloads, attribute bindings) → code generator.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`. Scalar math (`functions-math.ts`: `fit01`, `clamp`, `min`/`max`, `lerp`, `smooth`, `select`, rounding, powers, logarithms, trigonometry, `radians`, `isnan`, …, vector overloads component by component) and vector math (`functions-vector.ts`, helpers in `runtime-vector-math.ts`: `length`, `distance`, `normalize`, `dot`, `cross`, `getcomp`, `setcomp` (snippets only: it changes its argument), component `min`/`max`/`avg`/`sum`, `reflect`, `refract`) are built. A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`, `functions-attrib.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; the attribute reads (`prim`, `vertex`, `detail`, `attrib`, `npoints`/`nprimitives`/`nvertices`, `has*attrib`, `*attribtype`, `*attribsize`). A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; topology queries (`functions-topology.ts`: `primpoints`, `pointprims`, `vertexpoint`, `neighbours`, …) and half-edges (`functions-hedge.ts`: `pointhedge`, `hedge_*`), over per-point lists and a half-edge index from the geometry layer (`pointLists.ts`, `halfEdges.ts`) built on first use once per run and input (`TopologyCache` in the run's context). A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; strings (`functions-string.ts`: `sprintf`, `split`, `join`, `strip`, `find`, `replace`, the `re_` regex family, conversions). A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; spatial queries `nearpoint`, `nearpoints`, `pcfind`. A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; random and noise: `rand`, `random` (`functions-random.ts`), `xnoise`, `onoise`, `snoise`, `pnoise`, `curlnoise`, `curlxnoise` (`functions-noise.ts`, helpers in `runtime-noise.ts`, `-snoise`, `-xnoise`, `-curl`, `-random`). A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- The function table is separate from the core; the core table holds constructors and casts, `set`, `len` and `printf`. The library ([ADR 0005](adr/0005-function-library.md)) is added entry by entry, one file of entries per family (`functions-math.ts`, `functions-noise.ts`, `functions-geometry.ts`) with its helpers beside it (`runtime-<family>.ts`); `functions-library.ts` gathers them into two tables, one for snippets and one for parm expressions (no geometry functions), and says how to add a function. Built so far: `fit`, `noise`, `point`, `addpoint`, `geoself`; arrays (`functions-array.ts`: `append` … `slice`) and dicts (`functions-dict.ts`: `keys`, `isvalidindex`, `removeindex`). A library function that changes an argument (`push(a, 1)`) marks that parameter in `Overload.refs`: the argument must be a writable place, read once and written back after the call, as in VEX (ADR 0005). A function overloaded by return type is chosen by the type its context expects, which the checker passes down through assignments, casts, arithmetic and `?:`; with no context the call is an ambiguity error. The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not a table entry: the checker special-cases it, since its argument must be a constant parm name and becomes an entry of the program's parm list.
- **Wrangle**: runs a snippet over points, vertices, primitives or detail ("run over"). `@name` reads the current element of the input and writes the current element of the output; reads never see other elements' writes.
  - **Reads** look the name up in an order that depends on the run-over class; the first class that has it wins: vertices → vertex, point, primitive, detail; primitives → primitive, detail; points → point, detail; detail → detail. A name found nowhere reads its default (an attribute declaration's value, else the type's zero). A found attribute of another type than the binding is a problem, and the run does not happen (the input passes through).
  - **Writes** always go to the run-over class. A written attribute that exists on the run-over class is copied into a new output column; one that does not gets a new run-over column of that name, filled with the default (the declaration's value or the type's zero), not with the values read from another class. A name that exists only on another class therefore reads that class's value but writes a new run-over attribute; the other class's attribute is left alone, as in Houdini. Attributes not written are shared with the input, never copied.
  - `@group_name` reads and writes membership on the run-over class (detail has no groups). `@opinputN_name` reads input N at the same element numbers, with a warning and defaults when the input or attribute is missing.
  - Library functions that read geometry by name (`point(1, "P", 5)`) see the inputs as they came in, never the run's own writes. A missing input, attribute or element reads the type's zero. The geometry argument is an input number or `"opinput:N"`; `"op:/path"` stops the run with a problem, since operations know nothing of the graph.
  - Library functions that read geometry by name (`point(1, "P", 5)`) see the inputs as they came in, never the run's own writes. A missing input, attribute or element reads the type's zero.
  - Spatial queries (`nearpoint`, `nearpoints`, `pcfind`; `functions-spatial.ts`) go through a uniform grid of an input's points (`pointGrid` in the geometry layer), built on first use per input and channel and kept in the run's context (`ctx.pointSearch`) for the rest of the run.
  - Library functions that change the geometry (`addpoint`, `addprim`, `addvertex`, `remove*`, `set*attrib`, `set*group`) queue an edit in the run's context; the queue is applied after the `@` writes in a fixed order, adds → attribute sets → group sets → removals with renumbering last ([ADR 0005](adr/0005-function-library.md), addendum). Built: the setattrib family, add and remove of points, primitives and vertices, and groups (`in*group`, `set*group`, `expand*group`, `n*group` with name, glob and number-range patterns). The queue is applied after the last element, on top of the written attributes: added points get the given `P`, every other point attribute's default, and no group. No element sees another's edits, the new elements are not run over, and a run that fails applies none.
- `ch("name")` in a snippet reads the node's own parms; references to other nodes are parm expressions, which lovely-nodes keeps right on rename.
- Compile problems carry source ranges and become cook problems of the node; the node then outputs its input unchanged. Runtime errors do the same: a run that throws, or that uses up its loop limit (loop iterations of the whole run, all elements together; 100 million by default, `RunOptions.loopLimit`; the wrangle passes 10 million), returns its first input unchanged with a problem, keeping whatever `printf` printed.

## Adapter

- Maps each operation declaration to a lovely-nodes `NodeType` with reference `sop::<name>::v1` and port type `geometry` ([ADR 0004](adr/0004-node-type-names.md), provisional), and builds the registry together with lovely-nodes' `coreNodeTypes` (subnets, dots).
- Passes a parm declaration's `multiline` on to the `ParmTemplate`, so the Parameter panel draws the wrangle's snippet as a multi-line field.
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
- After every cook the app hands the cook's problems to `editorStore.setProblems` as lovely-nodes adapter problems (its ADR 0024; `src/app/editorProblems.ts`), the whole list each time, empty when clean: the network view marks the node red or yellow, and a snippet problem (`line:column` in its message) marks the Snippet parm. Only nodes upstream of the display node are cooked, so only they can be marked.
- Until the viewport exists, the page is the network view, the Parameter panel, the spreadsheet and the problems panel.

## What is built, and what is next

Built: a Test Geometry node (fixtures: quad, cube, line of points, grid) wired into an Attribute Wrangle, the cook with its cache, the spreadsheet (points, vertices, primitives, detail) and the problems panel with the `printf` log. There is no viewport yet.

Next, a thin slice end to end: box, grid, transform, merge and copy to points, and a viewport that orbits and shows the mesh with its edges. After it: polyextrude, groups, and picking faces in the viewport, to test the data structure on real modeling.

## Open decisions

Settle with the developer before building on them; record each as an ADR when settled.
- Vector parms: three float parms each, or ask lovely-nodes for parm tuples (`size: 3`), which its data model already anticipates.
- Primitive kinds beyond closed polygons: open polylines (Houdini's open polygons) now or later.
- How to compute normals for display: per face on the fly in the viewport, or an `N` attribute written by operations.
- Which node the spreadsheet shows: the selected node (cooked on demand, cache shared with the display cook) or the display node. The first slice shows the display node.
- Live or on-release cooking during parm drags. The first slice cooks live.
- A wrangle's loop budget while the user waits: the wrangle passes a fixed 10 million iterations, lower than the snippet layer's 100 million, because cooks run on the main thread. Options: keep a fixed interactive budget, check elapsed time instead of counting iterations, or run cooks off the main thread (a worker) so a long snippet does not freeze the page.

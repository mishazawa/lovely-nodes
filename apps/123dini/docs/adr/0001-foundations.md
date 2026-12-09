# 0001: Foundations

Status: accepted, 2026-12-07.

## Context

123dini is a browser application for procedural polygon modeling in the style of Houdini's SOPs. lovely-nodes (`~/Documents/dev/lovely-nodes`, `@lovely-nodes/*`) already gives a headless graph model, a Houdini-style network editor and a Parameter panel, and ships no evaluation engine by design. We need to decide what 123dini adds on top, how geometry is stored, how it is computed and drawn, and what we depend on.

## Decision

**A separate application on lovely-nodes.** lovely-nodes gives the graph model, the network editor and the Parameter panel. It knows nothing about geometry and stays that way: nothing is changed in lovely-nodes from this repo; what is missing there is raised with its developer. This repo adds a geometry engine, geometry operations exposed as a lovely-nodes adapter, a cook engine, a 3D viewport and an attribute spreadsheet.

**Browser only, TypeScript only, until a working prototype.** No backend, no C, no WebAssembly yet. Scope is modeling only: no simulations, no volumes, no sculpting.

*Superseded in part by [ADR 0003](0003-attribute-types.md): the attribute types are those listed there.* **Geometry is tables, as in Houdini.** Points, vertices, primitives and detail. An attribute is a typed column on one of them (`float`, `int`, `vector`, `string`); a group is a boolean column. Polygons can have any number of sides.

**Columns are flat typed arrays** (`Float32Array`, `Int32Array`, `Uint8Array`), so hot spots can later move to C or WebAssembly without changing the data layout.

**An operation is a pure function:** geometry and parms in, new geometry out. It never mutates its input and knows nothing about the graph or the UI.

**Cook from the display node of the current network upstream, with a cache per node;** only what changed is recomputed. Inside a subnet the viewport shows the display node of that subnet, whether or not it has a subnet output (as lovely-nodes ADR 0019, "What the viewer shows").

**Node types are declared once, next to the operation** (inputs, parms, defaults, labels), and registered with lovely-nodes from that declaration.

**The viewport draws with WebGL2 through twgl.js, with gl-matrix for the math.** No three.js and no scene-graph library: the camera, the orbit control and picking are our own code.

**Stack and code style follow lovely-nodes:** TypeScript strict, ES modules, Vite, Vitest; plain data, pure functions, side effects at the edges, one concept per file, no `any`. Allowed dependencies: `typescript`, `vite`, `vitest`, `@lovely-nodes/*`, `twgl.js`, `gl-matrix`; anything else needs the developer's approval first. Every function of the geometry and cook layers ships with headless tests in the same change.

*Superseded in part by [ADR 0002](0002-snippet-language.md): it adds the `snippet` layer.* **One package, layers as folders** (`geometry`, `operations`, `cook`, `adapter`, `viewport`, `app`), with the dependency rules of [ARCHITECTURE.md](../ARCHITECTURE.md) enforced by a test on imports and by a DOM-free type-check of the headless layers. A single app needs no workspaces; if a layer is ever published or reused, it becomes a package then.

### Depending on lovely-nodes

**Replaced by [ADR 0026](0026-in-the-lovely-nodes-repository.md)**: 123dini now lives in the lovely-nodes repository and reads the libraries from their sources there. Kept below as history.

We depend on the published packages from npm:

```json
"@lovely-nodes/core": "^0.2.0",
"@lovely-nodes/editor": "^0.2.0"
```

0.2.0 is the first release with the editor API we build on (`mountEditor`, `createEditorStore`, `mountNetworkView`, `mountParmPanel`; lovely-nodes ADR 0019). Vite, Vitest and `tsc` resolve them to their built `dist/` and its type declarations.

Before 0.2.0 we depended on a sibling checkout by local path (`file:../lovely-nodes/packages/*`, its `develop` branch), resolved to its TypeScript sources through the packages' `"source"` export condition (`customConditions` in `tsconfig.json`, `resolve.conditions` in the Vite configs, `server.fs.allow` for `../lovely-nodes`). That path dangled in every git worktree, so tests could not run there; the switch removed all of it. To try an unreleased lovely-nodes change, build its packages and `npm link` them for the time of the experiment; never commit the link.

## Consequences

- The graph, its JSON format, undo, selection and the Parameter panel come from lovely-nodes; we write none of them. A missing editor feature means a request to lovely-nodes, not a workaround here.
- The headless layers can be tested in Node and later ported to C or WebAssembly column by column.
- Immutability of typed arrays cannot be enforced by the language; it rests on the code style and on tests that check inputs are unchanged.
- Our own camera and picking cost code a library would give, in exchange for no scene graph between the geometry tables and the GPU.
- While on a local path, a broken or outdated lovely-nodes checkout breaks our build; switching to npm removes that coupling.

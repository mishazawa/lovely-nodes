# 0022: The scene is built once per state, from the previous one

Status: accepted 2026-12-07; built in [#216](https://github.com/mishazawa/lovely-nodes/issues/216).

## Context

The scene is derived from the editor state ([ADR 0007](0007-svg-network-view-behind-a-scene.md), [ADR 0019](0019-editor-state-and-editor-store.md)), so every `pointer/move` of a drag rebuilt the whole scene of the network: every `SceneNode`, every wire curve and every hit region, each wire sampled into 16 points. Only the dragged nodes and their wires change. It was also built twice per step: once in the editor store for hit-testing (without problems) and once in the network view to draw (with problems, `validate` run by the view). Measured with `npm run bench` before this change, a node-drag step plus the view's scene took about 9.6 ms at 2 000 nodes and 27.6 ms at 5 000.

Two places could hold what a step reuses: an explicit previous scene passed to `scene()`, or a cache keyed by object identity, as the wire index is ([ADR 0020](0020-wire-index-cached-by-list.md)).

## Decision

- **An explicit `previous`.** `scene(input, previous?)` takes `PreviousScene = { input, scene }`, the scene built before and the input it came from. No module-level cache: `scene` stays a pure function of its arguments, the previous scene lives only as long as its caller keeps it, and the test of the rule is plain (`scene(after, { input: before, scene: scene(before) })` equals `scene(after)`).
- **What is reused.** Nothing when the network, the node types or the enclosing node (a node's role depends on it) differ. Otherwise a node is taken from the previous scene as is when its graph node is the same object, its position has the same coordinates, its selection marks and its problems are equal, and the wires into and out of it are equal (or the wire array is the same one). A `subnet_input` names what feeds its subnet from outside, so it is reused only while the wire array is the same. A wire between two reused nodes keeps its curve and its hit-region points; a node reused keeps its hit regions. Hit regions stay in the same order, so `hitTest` gives the same answers.
- **One scene per state.** The editor store builds the scene of the current network for its state, the running drag and the graph, with `validate`'s problems (computed once per graph), from the previous one, and keeps it. `editorStore.getScene()` returns it; the network view draws it and the next pointer step hit-tests it. The view no longer calls `validate`.

## Consequences

- A node-drag step with the view's scene takes about 2.7 ms at 2 000 nodes and 8.6 ms at 5 000 (`npm run bench`). What is left grows with the network but is cheap per node: comparing each node with the previous one, sorting paths, and the editor store's own work (the layout copy, the state diff).
- The editor store now runs `validate` once per graph it shows a scene of, which the view used to do; a headless editor store computes the scene and the problems only when a pointer step or `getScene()` asks.
- `EditorStore` gains `getScene()`. The `Scene` it returns is described in `/internals`, with no stability promise.
- The reuse rule must follow `sceneNode`: an input added to what a `SceneNode` is built from has to be added to `reusedNode` too, or a reused node goes stale. The equality tests (`scene-reuse.test.ts`) cover moves, selection, renames, wires added, removed and reordered, flags, creates and deletes, boxes collapsed, problems, drags and a subnet input's caption.

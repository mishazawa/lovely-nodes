# Changelog

What changes for someone who builds on the packages, newest first. `@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` share one version, so one list covers all three. Add a line under Unreleased in the PR that makes the change, written for the user of the library: what they can do now, or what they must change in their code. `scripts/set-version.mjs` moves Unreleased under the new version at release ([docs/releasing.md](docs/releasing.md)).

## Unreleased

- **editor: an editor store beside core's store.** `createEditorStore({ store, types, data? })` holds the editor's state (`EditorState`: positions, boxes and notes, navigation, selection, the selected box or note, what is open over the network), follows every change of core's store, gives every node a position, and notifies once per change with core's events and editor events (`layout:changed`, `boxes:changed`, `network:changed`, `view:changed`, `selection:changed`, `overlay:changed`) in one list. `getData()` is the scene file's editor data; `replace(graph, data)` swaps in a loaded scene; `store` and `types` are the ones it was made with.
- **editor: the network view and the Parameter panel draw the editor store.** `mountNetworkView({ element, editorStore, history, keymap?, shake? })` replaces the options `store`, `types`, `layout`, `navigation` and `boxes`: create the editor store with `createEditorStore({ store, types, data })` and pass it. `getLayout`, `getBoxes`, `getView`, `getNavigation`, `getSelection` and `onSelectionChange` are gone: read `editorStore.getState()` (or `getData()` for what to save) and `editorStore.subscribe`. `mountParmPanel` takes `editorStore` instead of `selection`. To load a scene, call `editorStore.replace(graph, data)` and clear the history; the screens stay mounted.

## 0.1.0 — 2026-12-07

- **First release on npm.** `@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` install with `npm install`, as ES modules with TypeScript types and no dependencies of their own.
- **core: the headless graph.** Node types, commands with inverses, events, validation that reports problems without refusing a graph, rewrite passes, and load and save of the JSON format v1. It runs in the browser and in Node.
- **editor: the network view.** A Tab menu that finds nodes by name, alias or initials; dropping a node onto a wire, cutting wires, shaking a node out of a chain; display and bypass flags; subnets, dots, network boxes and sticky notes; copy and paste between graphs; undo for everything; a keymap you can replace.
- **editor: the Parameter panel.** Built from each node type's parm templates, with sliders, a middle-mouse ladder and help on hover.
- **adapter-ffmpeg: graph to command.** 17 ffmpeg nodes and a compiler from a graph to an `ffmpeg -filter_complex` command, with diagnostics that name the node at fault ([node reference](docs/nodes/ffmpeg.md)).

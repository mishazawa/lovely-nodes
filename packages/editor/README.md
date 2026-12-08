# @lovely-nodes/editor

The DOM editor of [lovely-nodes](https://github.com/mishazawa/lovely-nodes), a library for Houdini-style node-graph editors on the web: a canvas network view with a Tab menu, fast wiring, flags, subnets, dots, network boxes and sticky notes; a Parameter panel generated from node types; a configurable keymap and one undo history for graph and layout.

```bash
npm install @lovely-nodes/core @lovely-nodes/editor
```

The editor reads the graph from a `@lovely-nodes/core` store and changes it only through commands, so it knows nothing about what your nodes mean.

```ts
import { mountEditor } from "@lovely-nodes/editor";

const { store, editorStore, destroy } = mountEditor({ network: networkElement, parms: parmsElement, graph, types });
editorStore.subscribe(({ state, graph, gesture, events, message }) => {
  // Recompute, save, or show `message`.
});
```

`mountEditor` puts together the building blocks, which can be used alone: `createEditorStore({ store, types, data?, shake? })` holds the editor's state (positions, boxes and notes, navigation, selection, what is open over the network), the running gesture and the undo history beside core's store; `mountNetworkView({ element, editorStore, keymap? })` and `mountParmPanel({ element, editorStore, parmMenuItems? })` draw it (`parmMenuItems` gives the choices of a `string` parm whose template has a `menu`). Everything the user does is an intent, plain data (`editorStore.dispatch({ type: "selection/all" })`), so a script or an agent can drive the editor with no DOM at all: intents in, notifications out, JSON both ways. `loadSceneFile` and `saveSceneFile` read and write a graph with its editor data.

`@lovely-nodes/editor/internals` exports the pieces the editor is built from (the pure planners, gesture steps, scene and drawing). It comes with no stability promise: anything in it may change or go in any release.

The [playground](https://github.com/mishazawa/lovely-nodes/blob/main/playground/src/main.ts) is a complete example, and the [editor specs](https://github.com/mishazawa/lovely-nodes/tree/main/docs/editor) describe each part.

MIT licensed.

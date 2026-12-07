# @lovely-nodes/editor

The DOM editor of [lovely-nodes](https://github.com/mishazawa/lovely-nodes), a library for Houdini-style node-graph editors on the web: an SVG network view with a Tab menu, fast wiring, flags, subnets, dots, network boxes and sticky notes; a Parameter panel generated from node types; a configurable keymap and one undo history for graph and layout.

```bash
npm install @lovely-nodes/core @lovely-nodes/editor
```

The editor reads the graph from a `@lovely-nodes/core` store and changes it only through commands, so it knows nothing about what your nodes mean. Mount it with `mountNetworkView` and `mountParmPanel` over one `createEditorStore({ store, types })`, which also holds the undo history and takes intents (`editorStore.dispatch({ type: "selection/all" })`), so a script or an agent can drive the editor without a pointer. The [playground](https://github.com/mishazawa/lovely-nodes/blob/main/playground/src/main.ts) is a complete example, and the [editor specs](https://github.com/mishazawa/lovely-nodes/tree/main/docs/editor) describe each part.

MIT licensed.

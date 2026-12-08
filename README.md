# lovely-nodes

A TypeScript library for building node-graph editors that feel like Houdini's network editor, on the web.

- A **Tab menu** that finds nodes by name, alias or initials: `fh` → Flip Horizontal, `ctp` → Copy to Points.
- Fast wiring: drop a node onto a wire, cut wires with a knife stroke, shake a node out of a chain, wire many nodes in one stroke.
- Display and bypass flags, subnets you dive into, dots, network boxes and sticky notes.
- A **Parameter panel** generated from each node type, with sliders, a middle-mouse ladder and help on hover.
- Undo for everything, copy and paste between graphs, and a versioned JSON format that scripts and agents can read and write directly.

The library edits graphs; it **ships no evaluation engine**. What a graph means belongs to an *adapter*. The ffmpeg adapter included here compiles a graph into an `ffmpeg -filter_complex` command.

## Packages

| Package | What it is |
|---|---|
| [`packages/core`](packages/core) | The headless graph model: node types, commands with inverses, events, validation, JSON load and save, rewrite passes. Standard JS only; runs in the browser and Node. |
| [`packages/editor`](packages/editor) | The DOM editor: network view, Parameter panel, Tab menu, keymap, undo history. Knows nothing about any adapter. |
| [`packages/adapter-ffmpeg`](packages/adapter-ffmpeg) | 17 ffmpeg nodes and a compiler from graph to command line, with diagnostics that name nodes. See the [node reference](docs/nodes/ffmpeg.md). |
| [`playground`](playground) | A Vite page that puts the editor and the ffmpeg adapter together and shows the compiled command. It never runs ffmpeg. |

## Install

```bash
npm install @lovely-nodes/core @lovely-nodes/editor @lovely-nodes/adapter-ffmpeg
```

The packages are ES modules with TypeScript types and no dependencies of their own. Take only what you need: `core` alone runs headless in Node or the browser.

```ts
import { mountEditor } from "@lovely-nodes/editor";

const { editorStore } = mountEditor({ network: networkElement, parms: parmsElement, graph, types });
editorStore.subscribe(({ graph }) => recompute(graph));
```

`mountEditor` puts the network view and the Parameter panel over one editor store, which holds the editor's state and undo history beside core's store. A script or an agent drives the same editor store with plain-data intents and no DOM. `@lovely-nodes/editor/internals` exposes the editor's pure building pieces, with no stability promise.

## Try it

```bash
npm install
npm run dev
```

Open the printed URL. Press Tab over the network to add a node, drag from an output to an input to wire it, and click a node's right edge to make it the display node. The command below the network is what that node compiles to.

## Documentation

- [Writing an adapter for your program](docs/guides/writing-an-adapter.md): node types, labels and help, translating a graph, diagnostics, tests, a generated node reference.
- [ffmpeg node reference](docs/nodes/ffmpeg.md): what every ffmpeg node does, its inputs and outputs, and its parms. It is generated from the code.
- [Architecture](docs/ARCHITECTURE.md): layers, data model, commands and events, the ffmpeg compile pipeline.
- [Editor specs](docs/editor/): one file per part of the editor (network view, selection, history, subnets, boxes and notes, gestures, keymap).
- [Changelog](CHANGELOG.md): what each version changed.
- [Decisions](docs/adr): one ADR per decision, with its context and consequences.
- [Vocabulary](CONTEXT.md): what we mean by graph, network, subnet, parm and the other terms.

## Develop

```bash
npm test
```

```bash
npx tsc --noEmit
```

`npm run build` compiles the libraries into `dist/` and builds the playground. Some tests run real ffmpeg and are skipped when it is not installed; install ffmpeg to run them before you finish a change. Contributor rules (code style, tests, branches) are in [CLAUDE.md](CLAUDE.md); releases are described in [docs/releasing.md](docs/releasing.md).

## License

MIT

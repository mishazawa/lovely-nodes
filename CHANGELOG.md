# Changelog

What changes for someone who builds on the packages, newest first. `@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` share one version, so one list covers all three. Add a line under Unreleased in the PR that makes the change, written for the user of the library: what they can do now, or what they must change in their code. `scripts/set-version.mjs` moves Unreleased under the new version at release ([docs/releasing.md](docs/releasing.md)).

## Unreleased

## 0.1.0 — 2026-12-07

- **First release on npm.** `@lovely-nodes/core`, `@lovely-nodes/editor` and `@lovely-nodes/adapter-ffmpeg` install with `npm install`, as ES modules with TypeScript types and no dependencies of their own.
- **core: the headless graph.** Node types, commands with inverses, events, validation that reports problems without refusing a graph, rewrite passes, and load and save of the JSON format v1. It runs in the browser and in Node.
- **editor: the network view.** A Tab menu that finds nodes by name, alias or initials; dropping a node onto a wire, cutting wires, shaking a node out of a chain; display and bypass flags; subnets, dots, network boxes and sticky notes; copy and paste between graphs; undo for everything; a keymap you can replace.
- **editor: the Parameter panel.** Built from each node type's parm templates, with sliders, a middle-mouse ladder and help on hover.
- **adapter-ffmpeg: graph to command.** 17 ffmpeg nodes and a compiler from a graph to an `ffmpeg -filter_complex` command, with diagnostics that name the node at fault ([node reference](docs/nodes/ffmpeg.md)).

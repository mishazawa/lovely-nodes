# @lovely-nodes/core

The headless model behind [lovely-nodes](https://github.com/mishazawa/lovely-nodes), a library for Houdini-style node-graph editors: node types as data, a graph addressed by paths, commands with inverses, events, validation and a versioned JSON format. No dependencies, no DOM: it runs in the browser and in Node.

```bash
npm install @lovely-nodes/core
```

```ts
import { applyTransaction, coreNodeTypes, createRegistry, emptyGraph, saveGraph, validate, type NodeType } from "@lovely-nodes/core";

const blur: NodeType = {
  type: "demo::blur::v1",
  label: "Blur",
  inputs: [{ accepts: ["image"] }],
  outputs: [{ type: "image" }],
  parms: [{ name: "radius", type: "float", default: 2 }],
};
const types = createRegistry([blur, ...coreNodeTypes]);

const result = applyTransaction(emptyGraph(), [{ type: "node/create", nodeType: "demo::blur::v1", parent: "/" }], types);
if (result.ok) {
  console.log(validate(result.graph, types)); // blur1 has an empty required input
  console.log(JSON.stringify(saveGraph(result.graph)));
}
```

The library edits graphs and ships no evaluation engine: what a graph means belongs to an adapter, such as [`@lovely-nodes/adapter-ffmpeg`](https://www.npmjs.com/package/@lovely-nodes/adapter-ffmpeg). See the [adapter guide](https://github.com/mishazawa/lovely-nodes/blob/main/docs/guides/writing-an-adapter.md) and the [architecture](https://github.com/mishazawa/lovely-nodes/blob/main/docs/ARCHITECTURE.md).

MIT licensed.

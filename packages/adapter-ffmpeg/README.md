# @lovely-nodes/adapter-ffmpeg

The ffmpeg adapter for [lovely-nodes](https://github.com/mishazawa/lovely-nodes): ffmpeg filter node types and a compiler from a node graph to an `ffmpeg -filter_complex` command line, with diagnostics that name the node at fault. Compiling is pure and runs in the browser; the package never runs ffmpeg itself.

```bash
npm install @lovely-nodes/core @lovely-nodes/adapter-ffmpeg
```

```ts
import { compile, ffmpegTypes, formatCommand } from "@lovely-nodes/adapter-ffmpeg";
import { applyTransaction, coreNodeTypes, createRegistry, emptyGraph } from "@lovely-nodes/core";

const types = createRegistry([...Object.values(ffmpegTypes), ...coreNodeTypes]);
const built = applyTransaction(
  emptyGraph(),
  [
    { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/" },
    { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/" },
    { type: "wire/connect", from: { node: "/testsrc1", output: 0 }, to: { node: "/hflip1", input: 0 } },
    { type: "flag/set", path: "/hflip1", flag: "display", value: true },
  ],
  types,
);
if (built.ok) {
  const result = compile(built.graph, types);
  if (result.ok) console.log(formatCommand(result.args));
}
```

Every node is described in the [node reference](https://github.com/mishazawa/lovely-nodes/blob/main/docs/nodes/ffmpeg.md).

MIT licensed.

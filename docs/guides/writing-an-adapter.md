# Writing an adapter for your program

lovely-nodes edits graphs but does not run them. An **adapter** decides what a graph means for one program: it says which nodes exist and turns a graph into whatever that program takes as input, such as a command line, a script, API calls or a config file. The ffmpeg adapter (`packages/adapter-ffmpeg`) is the full worked example. This guide builds a smaller one, for ImageMagick's `magick` command, step by step.

An adapter has three parts:

1. **Node types**: plain data describing each kind of node (ports, parms, and the text people read).
2. **A translation**: a pure function from a graph to your program's input.
3. **Tests and docs**: golden tests on the translation, a few runs of the real program, and a node reference generated from the types.

The editor (`@lovely-nodes/editor`) needs nothing from the adapter except the node types.

## 1. Pick a namespace and port types

Every node type has a reference `namespace::name::vN`. The namespace is your adapter (`magick`), the name is short and unique within it (`flop`), and `vN` is its version. Bump the version only when you change a type in a way that breaks graphs already saved with it. Renaming a parm, removing one or changing what it means are breaking changes; adding a parm with a default, or rewording labels and help, are not.

Port types are strings you choose. Core only compares them: an output produces one type, and an input lists the types it accepts (`*` accepts anything). They colour wires, filter the Tab menu and power `validate`, but they never block an edit. ffmpeg uses `video` and `audio`; ImageMagick needs only `image`.

## 2. Declare node types

A node type is a plain object. Besides ports and parms, give every type a `label`, a `description` and, where it helps, `aliases`, and give every parm a `help` text ([ADR 0017](../adr/0017-node-type-labels-and-help.md)). These fields are what people see in the editor:

- **`label`**: the Title Case name shown in the Tab menu (`Flip Horizontal`). The Tab menu also finds it by the initials of its words (`fh`), so keep initials distinct between types. New nodes are still named after the type (`flop1`), so the program's own name stays visible in the graph.
- **`description`**: what the node does in a sentence or two. The first sentence goes into the reference index, so make it stand on its own. Name the program's own command or filter in it, e.g. "(ImageMagick's `-flop`)".
- **`aliases`**: words people might search for (`mirror`). The short name is already searchable, so do not repeat it.
- **parm `help`**: what the value does, its unit, its special values and, for expressions, the variables they can use. For example: "Width in pixels, or a percentage such as `50%`."

```ts
import { createRegistry, type NodeType } from "@lovely-nodes/core";

const IMAGE_IN = { accepts: ["image"] };
const IMAGE_OUT = { type: "image" };

export const read: NodeType = {
  type: "magick::read::v1",
  label: "Image In",
  description: "Reads an image file. Any format ImageMagick knows: PNG, JPEG, WebP, TIFF, …",
  aliases: ["load", "open"],
  inputs: [],
  outputs: [IMAGE_OUT],
  parms: [{ name: "file", label: "File", type: "string", default: "in.png", help: "Path to the image, relative to where magick runs." }],
};

export const flop: NodeType = {
  type: "magick::flop::v1",
  label: "Flip Horizontal",
  description: "Mirrors the image left to right (ImageMagick's `-flop`).",
  aliases: ["mirror"],
  inputs: [IMAGE_IN],
  outputs: [IMAGE_OUT],
  parms: [],
};

export const resize: NodeType = {
  type: "magick::resize::v1",
  label: "Resize",
  description: "Changes the image size, keeping its aspect ratio unless told otherwise (ImageMagick's `-resize`).",
  aliases: ["scale"],
  inputs: [IMAGE_IN],
  outputs: [IMAGE_OUT],
  parms: [
    {
      name: "geometry",
      label: "Size",
      type: "string",
      default: "50%",
      help: "A percentage (`50%`), a box the image fits in (`800x600`), or `800x600!` to ignore the aspect ratio.",
    },
  ],
};

export const write: NodeType = {
  type: "magick::write::v1",
  label: "Image Out",
  description: "Writes the image to a file; the extension picks the format.",
  aliases: ["save", "export"],
  inputs: [IMAGE_IN],
  outputs: [],
  parms: [{ name: "file", label: "File", type: "string", default: "out.png", help: "Path of the file to write, e.g. `out.webp`." }],
};

export const magickNodeTypes: readonly NodeType[] = [read, flop, resize, write];
export const magickTypes = createRegistry(magickNodeTypes);
```

The other fields are covered in [ARCHITECTURE.md](../ARCHITECTURE.md) under "Data model":

- `minInputs`: how many leading inputs are required; the rest are optional.
- `multiInput`: an ordered list of wires, like Houdini's Merge.
- Parm kinds `int`, `float`, `string`, `toggle` and `menu` (with `menuItems` and `menuLabels`).
- `range`: a soft slider range.

If your program can describe itself, as with `ffmpeg -h filter=<name>` or Python introspection, you can generate these objects from that output instead of writing them by hand.

## 3. Put them in an editor

Register your types next to `coreNodeTypes` (subnets and dots), then mount the editor: the network view and the Parameter panel over one editor store.

```ts
import { coreNodeTypes, createRegistry, emptyGraph } from "@lovely-nodes/core";
import { mountEditor } from "@lovely-nodes/editor";

const types = createRegistry([...magickNodeTypes, ...coreNodeTypes]);
const { editorStore } = mountEditor({
  network: document.getElementById("network")!,
  parms: document.getElementById("parms")!,
  graph: emptyGraph(),
  types,
});

editorStore.subscribe(({ graph, gesture }) => {
  if (gesture !== null) return; // recompute once a drag is over; drop this line to follow sliders live
  const result = compileMagick(graph, types);
  // Show result.args, or result.problems, next to the editor.
});
```

`mountEditor` also takes `store` instead of `graph` (a core store you made), `data` (the editor data of a loaded scene file, from `loadSceneFile`), `keymap` and `shake`, and returns `{ store, editorStore, destroy }`. Listen to the editor store, not to core's: it passes core's events along with its own (`layout:changed`, `selection:changed`, `network:changed` and the rest), once per change. `createEditorStore`, `mountNetworkView` and `mountParmPanel` are the building blocks `mountEditor` puts together, for a page that lays them out its own way. To drive the editor from a script or an agent, send intents: `editorStore.dispatch({ type: "node/add", nodeType: "magick::resize::v1", at: { x: 0, y: 0 } })`.

`playground/src/main.ts` adds persistence, load and save, the viewer rule inside subnets and a compiled-command panel on top of this.

## 4. Translate the graph

Translation is a pure function: it takes a graph and the types and returns either your program's input or a list of problems. It never runs the program. Running it is a side effect that belongs at the edge, such as a test, a server or a CLI.

A good order of steps (the ffmpeg adapter's pipeline, simplified):

1. **Pick the target.** Usually this is the display node of the root network (`displayHolder(graph, "/")`), or a node the caller names.
2. **Validate.** `validate(graph, types)` reports unknown types, bad menu tokens, empty required inputs and port-type mismatches. Fail only on problems in the target and what feeds it, so a broken branch elsewhere does not block the compile.
3. **Walk upstream.** `effectiveSource(graph, { node, input })` gives the output that really feeds an input. It looks through bypassed nodes, dots and subnet boundaries, so your translation never has to handle them.
4. **Emit.** Keep a table from node type to a small function that turns parms into your program's syntax. A type with no entry is a problem on that node, not an exception.

For a chain like `read → flop → resize → write`, that is all you need:

```ts
import { displayHolder, effectiveSource, forwardedSource, validate, type Graph, type NodeTypeRegistry, type ParmValue, type Path } from "@lovely-nodes/core";

type Parms = Readonly<Record<string, ParmValue>>;
type MagickResult = { ok: true; args: string[] } | { ok: false; problems: string[] };

/** What each node type adds to the `magick` command line. */
const emitters: Readonly<Record<string, (parms: Parms) => string[]>> = {
  "magick::read::v1": (parms) => [String(parms["file"])],
  "magick::flop::v1": () => ["-flop"],
  "magick::resize::v1": (parms) => ["-resize", String(parms["geometry"])],
  "magick::write::v1": (parms) => [String(parms["file"])],
};

export function compileMagick(graph: Graph, types: NodeTypeRegistry): MagickResult {
  const display = displayHolder(graph, "/");
  if (display === undefined) return { ok: false, problems: ["nothing to compile"] };
  // A bypassed display node stands for what it forwards.
  const target = forwardedSource(graph, { node: display, output: 0 })?.node ?? display;

  // The chain from the target up to its source, then reversed.
  const chain: Path[] = [];
  let path: Path | undefined = target;
  while (path !== undefined) {
    chain.push(path);
    path = effectiveSource(graph, { node: path, input: 0 })?.node;
  }
  chain.reverse();

  const inChain = new Set(chain);
  const problems = validate(graph, types).filter((problem) => inChain.has(problem.path));
  if (problems.length > 0) return { ok: false, problems: problems.map((problem) => `${problem.path}: ${problem.type}`) };

  const args: string[] = [];
  for (const nodePath of chain) {
    const node = graph.nodes[nodePath];
    const emit = node === undefined ? undefined : emitters[node.type];
    if (node === undefined || emit === undefined) return { ok: false, problems: [`${nodePath}: no emitter`] };
    args.push(...emit(node.parms));
  }
  return { ok: true, args };
}
```

Real graphs branch and merge. For those, see `packages/adapter-ffmpeg/src/compile.ts`. It takes the target's upstream subgraph, flattens subnets with core's `flattenSubnets` (which also removes dots), orders the nodes topologically, labels each output, and inserts a fan-out (`split`) where one output feeds several inputs.

## 5. Make errors point at nodes

When the program fails, its error should lead back to a node:

- **Name what you emit after node paths.** ffmpeg filters get instance names such as `crop@grade.crop1`, so ffmpeg's own log names the node. If your program has nothing like instance names, keep a source map from each emitted piece to its node path.
- **Translate the program's output.** `explainFfmpegError(stderr, result)` rewrites ffmpeg's log in graph terms. This is optional, but it is what makes a node editor feel better than a raw command line.
- **Return problems as data** (`{ type, path, … }`), not strings, so the editor can mark the node red and the app can word the message.

## 6. Optional: rewrite passes

If several nodes can collapse into a cheaper equivalent, write a rewrite pass ([ADR 0011](../adr/0011-rewrite-pass-contract.md)). ffmpeg's flips and rotations, for example, fold into at most two filters. Core finds the chains (`findChains`) and replaces them (`replaceChain`); your pass supplies the predicate and the fold. Passes run only inside compile, on a copy of the graph, and the source map remembers which user nodes a new node replaced.

## 7. Generate the node reference

Do not write node docs by hand: they drift. Render them from the types and let a test keep the file current:

```ts
// packages/adapter-magick/src/node-reference.test.ts
import { nodeReferenceMarkdown } from "@lovely-nodes/core";
import { expect, it } from "vitest";
import { magickNodeTypes } from "./node-types.js";

it("keeps docs/nodes/magick.md equal to the generated reference", async () => {
  const page = nodeReferenceMarkdown(magickNodeTypes, { title: "ImageMagick nodes", intro: "Every node the magick adapter registers." });
  await expect(page).toMatchFileSnapshot("../../../docs/nodes/magick.md");
});
```

After editing the types, `npx vitest run -u <that test file>` rewrites the page. The page has an index table (label, short name, initials, first sentence), then one section per node with its reference, how Tab finds it, its description, inputs, outputs and a parm table. See [docs/nodes/ffmpeg.md](../nodes/ffmpeg.md) for the result.

Also add a test that every type has a `label` and a `description`, that every parm has `help`, and that labels and their initials are unique. `packages/adapter-ffmpeg/src/node-reference.test.ts` has one to copy.

## 8. Test the translation

- **Golden tests** on the output for small graphs: the exact args or script text. They run everywhere, and CI runs nothing else.
- **Integration tests** that run the real program. Compare two runs in the same test, for example the compiled graph against a hand-written equivalent command, by hashing the output. Never compare against a stored hash, because hashes drift between program versions. Skip these tests when the program is not installed (see `packages/adapter-ffmpeg/src/test/run-ffmpeg.ts`).
- **Bypass, dots and subnets**: one test each that the translation looks through them. `effectiveSource` does the work, but a test catches a translation that reads wires directly.

## Checklist

- [ ] Namespace chosen; every reference is `namespace::name::v1`.
- [ ] Port types named; each input says which it accepts.
- [ ] Every type has a `label`, a `description` and, where useful, `aliases`; label initials are unique.
- [ ] Every parm has `help` with units, special values and expression variables.
- [ ] A pure translation returns output or problems tied to node paths; it never runs the program.
- [ ] Emitted pieces are named after node paths, so the program's errors lead back to nodes.
- [ ] Golden tests, skip-when-absent integration tests, and a generated node reference.

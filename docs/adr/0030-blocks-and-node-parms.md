# 0030: Blocks (begin, end, meta) and `node` parms

Status: accepted 2026-12-08; built 2026-12-08 (core, editor node tools and block areas, ffmpeg unrolling).

## Context

Houdini repeats part of a network with a **block**: a Block Begin and a Block End with nodes wired between them. A for-loop with feedback runs the body N times, each pass taking the last one's result; a for-each runs it once per piece; a further Block Begin set to Fetch Metadata gives the body `iteration`, `numiterations`, `value` and `ivalue`. The link between the nodes is not a wire: Block Begin's Block Path parm names its Block End, and the network editor wraps the nodes of a loop in a coloured blob whose colour comes from the begin and end nodes. Iterations, the gather method (feedback or merge) and the stop condition are Block End's parms.

lovely-nodes had no way to say "repeat this" or "feed this back": wires refuse loops (`wire-loop`), as in Houdini, and parms can reference parms (`(ch path)`, ADR 0023) but nothing can name a node. ADR 0023 left node references for later. Settled with the developer one question at a time (2026-12-08).

## Decision

### `node` parms

- **A new parm kind, `node`**: its value is a path to a node, relative to the holder (`../end1`) or absolute (`/net/end1`); the empty string names no node. Any node type of any adapter may declare one (Houdini's operator-path parms), not only blocks. Its template is `{ name, label?, type: "node", default, help? }`, the default usually `""`.
- **Stored as a plain string**, so the JSON format stays v1: the kind lives in the node type, not in the file. A node of an unknown type keeps its parms raw; nothing tells core which of them are paths, so they are not rewritten (as today for anything but expressions).
- **Rewritten like parm references**: `node/rename`, `node/reparent` (and so collapse and extract) and the editor's copy, paste and duplicate rewrite a `node` parm's path through the same rules as `rewriteReferences` (the path is kept when it still names the moved target, else rewritten in its style; a copy follows a copied target and keeps an outside one), each with a `parm:changed` and an inverse `parm/set` of the old text. The reference index learns these paths, so a rename finds the holders pointing into the moved subtree.
- **Validated**: a non-empty path that climbs above the root or names no node is a `broken-node-path` problem `{ type, path, parm, value, target, reason: "above-root" | "no-node" }` on the holder.
- A `node` parm may hold an expression like any parm, except a block link (below). The `(op path)` form inside expressions stays as ADR 0023 "Later" describes it.

### Blocks

- **Blocks are a core concept, declared by roles.** A node type may carry `block: { role: "begin", link } | { role: "meta", link } | { role: "end" }`, where `link` names one of its own `node` parms. Adapters register their own block types with their own parms (iterations, stop condition, gather method on the end; whatever the meta outputs), and decide what a block means. Core knows the roles, checks the structure and gives the block's members; it evaluates nothing.
- **Ports.** A `begin` has one fixed input (the initial value; optional or required as its type says) and one output; an `end` one input and one output; a `meta` no inputs and its adapter's outputs. An output typed `*` on a begin or end forwards the type of what reaches its input 0, as a bypassed node does (`effectiveSource` follows it), so one begin and end pair serves every port type.
- **The link goes begin → end and meta → end, as in Houdini.** A block is one `end` plus the nodes whose link names it: exactly one `begin` and any number of `meta`s. A link is a plain path, never an expression: the block must be known without evaluating anything.
- **`validate` checks only the structure**, on the nodes named:
  - `block-link` on a begin or meta whose link is an expression, empty, broken, names a node that is not an `end`, or names one in another network (`reason: "expression" | "empty" | "no-node" | "not-end" | "other-network"`);
  - `block-begin-count` on an end that no begin or more than one begin names (`count`);
  - `block-order` on a begin or meta that does not reach its end along wires (`reaches`). *Amended 2026-12-08 (issue #264): on a begin only. A meta may stay unwired, as Houdini's For-Each Fetch Metadata node does, the body reading it by path in parm expressions; one that does not reach its end is outside the body but still in the block's `metas`, kept with its block by collapse and extract and drawn in its area.*
  Wires from the body out to other nodes and from outside into the body are allowed; what they mean (the last iteration, a value per iteration, a constant for the loop) is the adapter's.
- **The body** is every node that a begin or meta of the block reaches and that reaches its end. `blocksOf(graph, network, types) → { end, begin, metas, body }[]` gives them per network, for adapters and the editor.
- **Splitting a block is refused.** Collapse, extract (`collapseIntoSubnetCommands`, `extractSubnetCommands`) refuse a plan that would put a begin or meta and its end in different networks (`splits-block`). `node/reparent` itself does not refuse, as wires do not block edits: a script that splits a block gets `block-link` `other-network` from `validate`.
- **Copying part of a block** follows the general rule: a copied begin or meta keeps pointing at the original end unless the end was copied too, when it points at the copy. A second begin on one end is a `block-begin-count` problem; a second meta is fine. Deleting an end deletes nothing else: its begin and metas show `block-link` `no-node`.

### Editor

- **Node tools in the Tab menu.** The host passes `tools`: `{ name, label, description?, aliases?, fragment }[]`, a clipboard fragment (nodes, wires, parms, relative paths) listed and searched beside the node types. A pick pastes the fragment at the menu's point through `fragment/paste` (renaming and rewriting as any paste), one history entry. An adapter ships its block as such a tool (begin, end and, if it has one, a meta, wired and linked); the block types stay in the menu for building one by hand. Tools are not limited to blocks.
- **The block's area.** The network view draws, behind the nodes, a rounded area around each block's begin, metas, body and end, as Houdini's blob. Its colour is the block's (the end's node colour once nodes have colours; until then `--ln-block`). Nested and parallel blocks draw overlapping areas.
- The Parameter panel shows a `node` parm as a text field holding the path; a node picker comes later.

### ffmpeg, the first user

- `ffmpeg::block_begin::v1` (link `block`, required input), `ffmpeg::block_end::v1` (`iterations`, int, default 1), no meta. The compile unrolls each block after `flattenSubnets` and before rewrite passes: the body is copied `iterations` times in a chain, each copy fed by the previous one's result; a wire from the body to outside takes the last iteration's node; 0 iterations passes the begin's input through. An expression in `iterations` is `expression-unsupported`, as elsewhere. Integration tests compare the compiled loop with the same chain written out by hand.

## Consequences

- `ParmKind` grows `node`; the Parameter panel, `parseParmInput`/`parmFieldText`, paste of values and the reference index handle it. Old files load unchanged.
- `NodeType` grows `block`; `coreNodeTypes` gains nothing (block types are the adapters').
- `validate` grows `broken-node-path`, `block-link`, `block-begin-count`, `block-order`; `describeProblem` describes them.
- The collapse and extract planners grow `splits-block`; `describePlanError` describes it.
- `mountEditor`, `createEditorStore` grow `tools`; the scene grows block areas.
- Not yet: a meta and a merge gather in ffmpeg (they need an adapter that evaluates), per-node colours, a node picker, `(op path)` in expressions, loops in an adapter that evaluates (build123d), feedback in a live engine.

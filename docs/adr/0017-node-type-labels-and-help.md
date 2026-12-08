# 0017: Node type labels, descriptions and help

## Context
A node type was known only by its reference (`ffmpeg::hflip::v1`). The Tab menu listed `hflip`, `amix`, `aconcat`, and the Parameter panel showed `ffmpeg::hflip::v1` with bare parm labels. Anyone who does not already know ffmpeg's filter names could not tell what a node does, what its parms mean, or which expressions they take. The only explanations were comments in the adapter's source. Houdini shows a readable label in its Tab menu ("Copy to Points" for `copytopoints`), and you can find a node by the initials of that label (`ctp`). ARCHITECTURE.md already planned help as a later optional field on parm templates.

## Decision
- **New optional fields on `NodeType`:** `label` (the name people read, e.g. `Flip Horizontal`), `description` (what the node does, a sentence or a short paragraph) and `aliases` (other words the Tab menu finds it by, e.g. `mirror`). **New optional field on `ParmTemplate`:** `help` (one or two sentences: what the parm does, its units, its special values and expression variables).
- **They are display data only.** They are not saved in graphs and are not part of the type reference, so adding or rewording them never changes a saved file or a compile.
- **Nodes are still named after the type** (`hflip1`, not `flip_horizontal1`), as in Houdini. ffmpeg's log then names the filter and the node the same way (`hflip@hflip1`).
- **The Tab menu** shows the label and, dimmed, the short type name. The description and the full reference appear on hover. Search ranks results in this order:
  1. the label, short name or an alias starts with the query;
  2. the query is made of the starts of the label's (or an alias's) words, in order and possibly skipping words: `ctp`, `copy po` and `awra` (attribute wrangle) all match;
  3. the label, short name or an alias contains the query;
  4. the full reference contains the query;
  5. the query's characters appear in order in the label, short name or an alias, or in the full reference.
  A type without a label behaves as before: its short name is used.
- **The Parameter panel** shows the type's label next to its reference, then the description. A parm's `help` is the label cell's tooltip, and the cell is marked with a dotted underline.
- **A reference page is generated, not written:** core's `nodeReferenceMarkdown(types, { title, intro })` renders any adapter's types as Markdown (an index, then for each node its inputs, outputs and a parm table). The ffmpeg adapter keeps `docs/nodes/ffmpeg.md` in step with a file-snapshot test. Every ffmpeg type must have a label and a description, every parm must have help, and labels and their initials are unique.

## Consequences
- An adapter that skips these fields still works, but its users see bare type names.
- Rewording a label or help text regenerates `docs/nodes/ffmpeg.md`: run `npx vitest run -u packages/adapter-ffmpeg/src/node-reference.test.ts`.
- Labels are English only. Localization would come later as a lookup keyed by type reference and parm name, outside the node type.
- Folders, visibility conditions and tuples remain future optional fields on parm templates.

## Amendment (2026-12-08)
Ports get `help` too (`InputPort`, `MultiInputPort`, `OutputPort`), so a port's `label` stays a short name (`Geometry`) and the explanation goes in `help`: the Parameter panel shows an input's help as its label's tooltip, and the reference page adds it to the port's line. A label longer than the panel's label column is cut with an ellipsis, its full text in the tooltip.

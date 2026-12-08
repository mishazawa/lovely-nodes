# 0021. For-Each loops on lovely-nodes blocks

Status: accepted, 2026-12-08. Issue #28 (For-Each); lovely-nodes 0.4.1 (blocks, its ADR 0030).

## Context

Houdini repeats part of a network with For-Each loops: a Block Begin and a Block End around a body, run once per piece of the geometry, a number of times, or feeding each result into the next. lovely-nodes 0.4 has blocks: node types with a `begin`, `meta` or `end` role, a `node` parm that links begin and meta to their end, and the structure checked (`validate`, `blocksOf`); what a block means is the adapter's. Two decisions were taken with the developer: which loops (all three of Houdini's methods at once, as Houdini does, rather than some first), and how the body reads the iteration (Houdini's way: a metadata node with detail attributes, read in a wrangle through a wire and in parm expressions with `detail()`, rather than a built-in `iteration()`).

## Decision

- **Three node types.** Block Begin (`block_begin`, role `begin`; Method: Fetch Feedback, Fetch Piece or Point, Fetch Input), Block Metadata (`block_meta`, role `meta`; Houdini makes it a Block Begin set to Fetch Metadata, but a lovely-nodes role belongs to a type), Block End (`block_end`, role `end`; Iteration Method By Pieces or Points or By Count, Gather Method Feedback or Merge Each Iteration, Piece Elements, Piece Attribute, Iterations, Start Value, Increment, Single Pass). Begin and metadata name the end with Block Path, a `node` parm (a new `ParmKind`), which lovely-nodes rewrites when nodes are renamed or pasted. The end's optional second input gives the geometry to split; unwired, the begin's input.
- **The cook runs the loop** (`src/cook/cook.ts`, `src/cook/blocks.ts`). Cooking a Block End finds its block (the begin and metadata linking to it; the body is what they reach along wires that reaches the end, as lovely-nodes' `blocksOf`), plans the iterations (`loopPlan` in `src/operations/block.ts`: pieces split by attribute value in order of first appearance, or one per element), then cooks the end's first input once per iteration in an **iteration context**: there the begin outputs the iteration's geometry and each metadata node its numbers (`iteration`, `numiterations`, `value`, `ivalue` as detail attributes). Results are merged or the last one taken.
- **Cache per iteration.** A body node keeps one cache entry per iteration context (`/foreach_end1:3`; nested loops chain them), so an unchanged loop is all cache hits and a new iteration computes only itself. Nodes outside the block are cooked once, outside any context. Plans and metadata geometry are cached with the end, so the begin's pieces are the same objects from cook to cook.
- **Outside its loop**, a begin or metadata node (the display flag on a body node) shows the first iteration that runs, or Single Pass's, as in Houdini.
- **`detail("path", "name", index)` in parm expressions**, as Houdini's hscript: literal arguments, the path read from the holding node; the cook cooks that node in the current iteration and the value replaces the call before evaluation. A value read this way is not remembered between parms, since it changes per iteration.
- Problems of the body are reported once, not once per iteration; `printf` lines of all iterations are joined per node.
- **Ready-made loops in the Tab menu** (lovely-nodes node tools): For-Each Named Primitive, For-Each Primitive, For-Each Point, For Loop, For Loop with Feedback; a begin wired to an end, linked and set.

## Consequences

- lovely-nodes requires a `meta` node to reach its end along wires (its `block-order` problem). Houdini's metadata node usually stays unwired and is read with `detail()`; here an unwired Block Metadata is marked by the editor, so the Tab tools leave it out and it is wired into the body (a wrangle's second input) to be valid. A request to lovely-nodes may relax this.
- `detail()` paths in expressions are not rewritten on rename (lovely-nodes rewrites `(ch path)` references and `node` parms only).
- Splitting into pieces is one pass over the geometry per piece: fine for hundreds of pieces, slow for many thousands.
- No While loop and no Connectivity node yet (Houdini's For-Each Connected Piece needs one).

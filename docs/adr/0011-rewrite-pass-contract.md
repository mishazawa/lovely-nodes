# 0011: Rewrite pass contract

## Context
ARCHITECTURE promised that "core supplies subgraph pattern matching and replacement; adapters supply the rules", and the ffmpeg compiler ran an empty list of `Graph → Graph` passes. Transform fusion (ffmpeg `transpose`/`hflip`/`vflip`) and the later build123d case (Rotate/Move → one `Location`) are both linear: a run of nodes, one feeding the next, that folds into one value. Nothing we know needs a general subgraph pattern engine, which would bring overlapping matches and match order with it. Error mapping from ADR 0010 must keep naming the user's nodes after a rewrite. Settled in the map ticket "Rewrite pass contract in core" (#57).

## Decision
- **Chain matching, not subgraph patterns.** Core provides `findChains(graph, isFoldable)`: starting from a node, walk upstream while the node satisfies the adapter's predicate and its output has exactly one consumer; the result is the maximal foldable chains. The compile target may be a chain's last node: the replacement's last node becomes the target, or, when the chain folds to nothing, the node feeding the chain does. Core also provides `replaceChain(graph, chain, newNodes)`, which cuts the chain out, inserts 0..N new nodes and reconnects the wires at both ends (multi-inputs included), returning the new graph and its origins.
- **The adapter owns meaning.** A pass is the adapter's predicate plus its fold: a monoid whose combine is associative, so a chain of any length folds into one element. The predicate takes the node, not just its type, because parms decide foldability (`transpose` with `passthrough` is not foldable). One pass folds one kind of chain; mixed kinds never fold together.
- **Where passes run.** Only inside `compile`, on the compile subgraph copy, after `validate` and before stream inference. The user's graph, undo history and JSON never see a rewrite.
- **Fixpoint loop.** The passes run in order, repeatedly, until a full round changes nothing. A pass that finds nothing returns the same graph object (reference equality means "unchanged"). Every pass must shrink the graph or leave it alone; an iteration limit turns a runaway pass into a compile problem naming the pass. A loop, not recursion: core returns errors as results, and the stack limit is engine-dependent and anonymous.
- **Provenance.** A pass returns `{ graph, origins }`, where `origins` maps each new node to every user node it replaced (`transpose1_fused ← [transpose1, hflip1, transpose2]`). Core keeps origins out of the graph model, so JSON is unaffected. The compile source map (ADR 0010) composes origins across passes, so `explainFfmpegError` names all the original nodes. New nodes are named from the chain's first node with a suffix that cannot clash with user names.
- Generator-branch cloning for sequential consumers (ADR 0010) stays a separate compile step after stream inference; it is not a rewrite pass.

## Consequences
- ARCHITECTURE's "subgraph pattern matching" becomes "chain matching". A future rule that needs branches or merges reopens this ADR.
- The first pass is D4 fusion in the ffmpeg adapter; its rules are the map ticket "Transform fusion rules (ffmpeg)".
- Fusion across subnet boundaries is still open: it depends on whether compile flattens subnets before passes.

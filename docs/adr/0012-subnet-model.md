# 0012: Subnet model

> Port counts revised by [ADR 0014](0014-subnet-ports-and-commands.md): `inputs`/`outputs` are subnet parms fixed at creation (min 4 / 1), and `subnet_output` has an `output` index.

## Context
Paths and the flat node table already allow nesting (ADR 0003), but nothing said how a subnet's ports reach its inner network or what it outputs. A wire always joins two nodes of one network, and `validate`, the compiler, chain matching (ADR 0011) and JSON v1 all rely on that. Houdini is the reference: a subnet has 4 inputs, appears inside as 4 indirect inputs, and outputs its Output node, else its display node. Settled in the stage 2 map ticket "Subnet model" (#60).

## Decision
- **Subnet is a core node type**, `core::subnet::v1`, with fixed ports like any type: **4 optional inputs and 1 output**, all typed `*`. Changing the number of ports belongs to digital assets (out of scope); ports never depend on a subnet's contents, so the type registry stays the only source of port counts.
- **Inputs inside are nodes.** `core::subnet_input::v1` (0 → 1, `*`) has an int parm `input` 1–4 naming the subnet input it stands for (port index `input − 1`). Several may name the same input. Wires from it are ordinary wires inside the subnet's network; the wire model does not change.
- **Output inside is a node.** `core::subnet_output::v1` (1 → 0). The subnet's output is what feeds its `subnet_output`; with none, the inner network's display node, as in Houdini.
- **Display, bypass** work unchanged: each network, inner ones included, has exactly one display node; a bypassed subnet forwards its input 0.
- **`subnet_input` and `subnet_output` are valid only inside a subnet**; in the root network they are a `validate` problem. Nesting depth is unlimited.
- **Types across the boundary.** `validate` looks through subnet boundaries the way it already looks through bypassed nodes: a `subnet_input` is checked against the real source wired to the subnet outside. An unwired subnet input acts like a bypassed node with an empty input 0: the problem lands on the consumer inside.
- **Compile flattens.** Before rewrite passes, compile replaces every `subnet_input` with the outer source and every subnet with what feeds its output, so passes and emission see a flat graph and fusion crosses former boundaries. A compile target that is a subnet compiles its output.
- **JSON v1 is unchanged**: subnets and their children are ordinary nodes at nested paths.
- **Atomic nodes** (every adapter node such as `ffmpeg::output`) are implemented by the adapter and have no inner network; `ffmpeg::output` writes a file and has nothing to do with `subnet_output`.

## Consequences
- Collapsing a selection into a subnet assigns distinct outer wires to distinct inputs (up to 4): map ticket "Subnet commands and undo".
- Node references (Houdini spare inputs: a parm holding a path to any node) come with the expression system, not stage 2 (map ticket #71); when they come they must survive flattening.
- Compile blocks, if they come, are likely a flag on a subnet rather than a Begin/End node pair.

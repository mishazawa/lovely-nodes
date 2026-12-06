# 0016: A bypassed node is a pass-through for validation

## Context
Bypass forwards what reaches a node's input 0 in place of its output, and compile already drops a bypassed node and rewires around it. But `validate` still checked the bypassed node as if it ran. It reported the wires into it against its own inputs, and it reported `bypass-type-mismatch` when the type it forwarded differed from its declared output 0 type. Because a compile fails on problems upstream of its target, bypassing an audio `amix` that had been dropped into a video chain still failed to compile, even though ffmpeg would never see the `amix`. In Houdini, bypassing a node simply turns it off and lets the data flow through.

## Decision
- **No type checks on a bypassed node.** `validate` skips type checks on a bypassed node's own inputs and drops the `bypass-type-mismatch` problem.
- **Consumers are checked against the forwarded type.** That is the type of what reaches the bypassed node's input 0, found through chains of bypassed nodes, dots and subnet boundaries (`forwardedSource`). A real mismatch is therefore reported on the consumer, never on the bypassed node.
- **Empty inputs:** an empty input 0 on a bypassed node is still reported on its consumer as `empty-input`, as before.
- **Structural checks still apply** to a bypassed node: unknown type, parm problems, ports out of range, network placement.
- **Editor:** it uses the same forwarded type when choosing ports (drop onto a wire, Tab on a wire).

## Consequences
- A bypassed node can sit anywhere without blocking a compile. What matters is whether what flows through fits the nodes downstream.
- The `bypass-type-mismatch` problem variant no longer exists.
- Refines ADR 0004: types still never block an edit, and now they never block a node that is switched off either.

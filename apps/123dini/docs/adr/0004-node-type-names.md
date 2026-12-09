# 0004: Node type names and the geometry port type

Status: accepted, provisional, 2026-12-08. Developer to confirm; until then the names below are what the code registers.

## Context

lovely-nodes identifies a node type by a reference `namespace::name::vN` and colours and checks wires by port type names the adapter chooses (its adapter guide, "Pick a namespace and port types"). `docs/ARCHITECTURE.md` listed both as an open decision. The first slice (Test Geometry → Attribute Wrangle in the editor) needs them to exist. A reference is stored in every saved graph, so changing it later means a migration of saved files; nothing is saved yet, so today it is free.

## Decision

- **Namespace `sop`**, as Houdini calls geometry operators. Each operation registers as `sop::<name>::v1`, where `<name>` is the operation declaration's `name` (`sop::attribwrangle::v1`, `sop::testgeometry::v1`). New nodes are named after it (`attribwrangle1`), as lovely-nodes does.
- **Version `v1`** for every type until one changes in a way that breaks saved graphs (a parm renamed or removed, or its meaning changed); then that type alone gets `v2`. Adding a parm with a default, or rewording labels and help, keeps the version.
- **One port type, `geometry`.** Every geometry output produces it and every geometry input accepts only it. lovely-nodes' subnets and dots (`*`) carry it through.
- The adapter owns these names (`SOP_NAMESPACE`, `GEOMETRY_PORT`, `nodeTypeRefOf` in `src/adapter/nodeType.ts`); operations declare only the bare `name` and know nothing of references.

## Consequences

- Saved graphs will hold `sop::…::v1` references; renaming the namespace after files exist needs a load-time migration.
- With one port type, port-type checks never fire between our nodes. A second type (if non-geometry data ever flows on wires) is a new decision.
- If the developer picks other names, the change is the constants in `src/adapter/nodeType.ts`, the generated `docs/nodes/sop.md` and this ADR.

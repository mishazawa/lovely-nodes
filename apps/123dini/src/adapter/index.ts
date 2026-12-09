// Public API of the adapter layer: turns the operation declarations into
// lovely-nodes node types and the registry the editor and the cook use.
// May import: geometry, operations, @lovely-nodes/core. Standard JS only. See docs/ARCHITECTURE.md.
export { FIRST_VERSION, GEOMETRY_PORT, SOP_NAMESPACE, nodeTypeOf, nodeTypeRefOf } from "./nodeType.js";
export { declarationOf, geometryNodeTypes, nodeTypes, operationOf } from "./registry.js";

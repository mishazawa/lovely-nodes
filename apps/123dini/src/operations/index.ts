// Public API of the operations layer: one file per operation, a pure function
// (input geometries + parms -> new geometry) declared next to its node type data.
// May import: geometry, snippet. Standard JS only. See docs/ARCHITECTURE.md.
import { attribWrangle } from "./attribwrangle.js";
import type { Operation } from "./declaration.js";
import { fileCache } from "./filecache.js";
import { testGeometry } from "./testgeometry.js";

export { cleanResult, menuToken, stringParm } from "./declaration.js";
export type {
  InputDeclaration,
  MenuItem,
  Operation,
  OperationDeclaration,
  OperationInputs,
  OperationProblem,
  OperationResult,
  OperationRun,
  ParmDeclaration,
  ParmKind,
  Parms,
  PlainParmValue,
} from "./declaration.js";
export { attribWrangle, attribWrangleDeclaration, DEFAULT_WRANGLE_SNIPPET } from "./attribwrangle.js";
export { fileCache, fileCacheDeclaration } from "./filecache.js";
export { testGeometry, testGeometryDeclaration } from "./testgeometry.js";

/** Every operation, in Tab menu order. */
export const OPERATIONS: readonly Operation[] = [attribWrangle, fileCache, testGeometry];

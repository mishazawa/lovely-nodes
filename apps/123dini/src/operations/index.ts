// Public API of the operations layer: one file per operation, a pure function
// (input geometries + parms -> new geometry) declared next to its node type data.
// May import: geometry, snippet. Standard JS only. See docs/ARCHITECTURE.md.
import { attribWrangle } from "./attribwrangle.js";
import { box } from "./box.js";
import { copyToPoints } from "./copytopoints.js";
import type { Operation } from "./declaration.js";
import { fileCache } from "./filecache.js";
import { grid } from "./grid.js";
import { merge } from "./merge.js";
import { testGeometry } from "./testgeometry.js";
import { xform } from "./xform.js";

export { cleanResult, menuToken, numberParm, stringParm, toggleParm, vectorParm, vectorParms } from "./declaration.js";
export type {
  ButtonDeclaration,
  InputDeclaration,
  MultiInputDeclaration,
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
  StashUse,
} from "./declaration.js";
export { attribWrangle, attribWrangleDeclaration, DEFAULT_WRANGLE_SNIPPET } from "./attribwrangle.js";
export { box, boxDeclaration } from "./box.js";
export { copyToPoints, copyToPointsDeclaration } from "./copytopoints.js";
export { fileCache, fileCacheDeclaration } from "./filecache.js";
export { grid, gridDeclaration } from "./grid.js";
export { merge, mergeDeclaration } from "./merge.js";
export { testGeometry, testGeometryDeclaration } from "./testgeometry.js";
export { xform, xformDeclaration } from "./xform.js";

/** Every operation, in Tab menu order. */
export const OPERATIONS: readonly Operation[] = [attribWrangle, box, copyToPoints, fileCache, grid, merge, testGeometry, xform];

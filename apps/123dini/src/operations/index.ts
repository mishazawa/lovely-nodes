// Public API of the operations layer: one file per operation, a pure function
// (input geometries + parms -> new geometry) declared next to its node type data.
// May import: geometry, snippet. Standard JS only. See docs/ARCHITECTURE.md.
import { add } from "./add.js";
import { attribCreate } from "./attribcreate.js";
import { attribPromote } from "./attribpromote.js";
import { attribTransfer } from "./attribtransfer.js";
import { attribWrangle } from "./attribwrangle.js";
import { blast } from "./blast.js";
import { bound } from "./bound.js";
import { box } from "./box.js";
import { copyToPoints } from "./copytopoints.js";
import { curve } from "./curve.js";
import type { Operation } from "./declaration.js";
import { divide } from "./divide.js";
import { fileCache } from "./filecache.js";
import { file } from "./file.js";
import { fuse } from "./fuse.js";
import { grid } from "./grid.js";
import { groupCreate } from "./groupcreate.js";
import { line } from "./line.js";
import { measure } from "./measure.js";
import { merge } from "./merge.js";
import { clip } from "./clip.js";
import { mirror } from "./mirror.js";
import { normal } from "./normal.js";
import { blockBegin, blockEnd, blockMeta } from "./block.js";
import { nullOperation } from "./null.js";
import { polyBevelOperation } from "./polybevel.js";
import { polyExtrudeOperation } from "./polyextrude.js";
import { reverse } from "./reverse.js";
import { testGeometry } from "./testgeometry.js";
import { circle } from "./circle.js";
import { scatter } from "./scatter.js";
import { sort } from "./sort.js";
import { sphere } from "./sphere.js";
import { subdivide } from "./subdivide.js";
import { sweep } from "./sweep.js";
import { switchOperation } from "./switch.js";
import { torus } from "./torus.js";
import { tube } from "./tube.js";
import { xform } from "./xform.js";

export { cleanResult, countParm, declaredParms, findParm, instanceName, menuToken, multiparmCount, numberParm, stringParm, toggleParm, vectorParm, vectorParms } from "./declaration.js";
export type {
  ButtonDeclaration,
  InputDeclaration,
  MultiInputDeclaration,
  MultiParmDeclaration,
  MenuItem,
  Operation,
  OperationDeclaration,
  BlockRoleDeclaration,
  OperationInputs,
  OperationProblem,
  OperationResult,
  OperationRun,
  ParmDeclaration,
  ParmKind,
  Parms,
  PlainParmValue,
  SelectorClass,
  SelectorDeclaration,
  StashUse,
} from "./declaration.js";
export { CLASS_TOKEN, selectorClass, selectorElements } from "./selector.js";
export { add, addDeclaration, keepPoints } from "./add.js";
export { nullDeclaration, nullOperation } from "./null.js";
export {
  beginMethod,
  blockBegin,
  blockBeginDeclaration,
  blockEnd,
  blockEndDeclaration,
  blockMeta,
  blockMetaDeclaration,
  gatherResults,
  loopPlan,
  metadataGeometry,
  splitPieces,
  type BeginMethod,
  type LoopPlan,
  type LoopValue,
} from "./block.js";
export { switchDeclaration, switchIndex, switchOperation } from "./switch.js";
export { attribCreate, attribCreateDeclaration } from "./attribcreate.js";
export { attribPromote, attribPromoteDeclaration } from "./attribpromote.js";
export { attribTransfer, attribTransferDeclaration } from "./attribtransfer.js";
export { attribWrangle, attribWrangleDeclaration, DEFAULT_WRANGLE_SNIPPET } from "./attribwrangle.js";
export { blast, blastDeclaration } from "./blast.js";
export { bound, boundDeclaration } from "./bound.js";
export { box, boxDeclaration } from "./box.js";
export { measure, measureDeclaration } from "./measure.js";
export { scatter, scatterDeclaration } from "./scatter.js";
export { sort, sortDeclaration } from "./sort.js";
export { copyToPoints, copyToPointsDeclaration } from "./copytopoints.js";
export { curve, curveDeclaration, parseCoords } from "./curve.js";
export { divide, divideDeclaration } from "./divide.js";
export { fileCache, fileCacheDeclaration } from "./filecache.js";
export { file, fileDeclaration, fileStashName, OPEN_FILE_BUTTON } from "./file.js";
export { fuse, fuseDeclaration } from "./fuse.js";
export { grid, gridDeclaration } from "./grid.js";
export { groupCreate, groupCreateDeclaration } from "./groupcreate.js";
export { line, lineDeclaration } from "./line.js";
export { merge, mergeDeclaration } from "./merge.js";
export { clip, clipDeclaration } from "./clip.js";
export { mirror, mirrorDeclaration } from "./mirror.js";
export { normal, normalDeclaration } from "./normal.js";
export { polyBevelDeclaration, polyBevelOperation } from "./polybevel.js";
export { polyExtrudeDeclaration, polyExtrudeOperation } from "./polyextrude.js";
export { reverse, reverseDeclaration } from "./reverse.js";
export { testGeometry, testGeometryDeclaration } from "./testgeometry.js";
export { circle, circleDeclaration } from "./circle.js";
export { sphere, sphereDeclaration } from "./sphere.js";
export { subdivide, subdivideDeclaration } from "./subdivide.js";
export { builtInSection, sweep, sweepDeclaration } from "./sweep.js";
export { torus, torusDeclaration } from "./torus.js";
export { tube, tubeDeclaration } from "./tube.js";
export { xform, xformDeclaration } from "./xform.js";

/** Every operation, in Tab menu order. */
export const OPERATIONS: readonly Operation[] = [add, attribCreate, attribPromote, attribTransfer, attribWrangle, blast, blockBegin, blockEnd, blockMeta, bound, box, circle, clip, copyToPoints, curve, divide, file, fileCache, fuse, grid, groupCreate, line, measure, merge, mirror, normal, nullOperation, polyBevelOperation, polyExtrudeOperation, reverse, scatter, sort, sphere, subdivide, sweep, switchOperation, testGeometry, torus, tube, xform];

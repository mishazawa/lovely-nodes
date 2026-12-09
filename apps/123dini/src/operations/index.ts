// Public API of the operations layer: one file per operation, a pure function
// (input geometries + parms -> new geometry) declared next to its node type data.
// May import: geometry, snippet. Standard JS only. See docs/ARCHITECTURE.md.
import { add, addDeclaration } from "./add.js";
import { attribCreate, attribCreateDeclaration } from "./attribcreate.js";
import { attribPromote, attribPromoteDeclaration } from "./attribpromote.js";
import { attribTransfer, attribTransferDeclaration } from "./attribtransfer.js";
import { attribWrangle, attribWrangleDeclaration } from "./attribwrangle.js";
import { blast, blastDeclaration } from "./blast.js";
import { bound, boundDeclaration } from "./bound.js";
import { box, boxDeclaration } from "./box.js";
import { copyToPoints, copyToPointsDeclaration } from "./copytopoints.js";
import { curve, curveDeclaration } from "./curve.js";
import type { Operation, OperationDeclaration } from "./declaration.js";
import { divide, divideDeclaration } from "./divide.js";
import { fileCache, fileCacheDeclaration } from "./filecache.js";
import { file, fileDeclaration } from "./file.js";
import { fuse, fuseDeclaration } from "./fuse.js";
import { grid, gridDeclaration } from "./grid.js";
import { groupCreate, groupCreateDeclaration } from "./groupcreate.js";
import { line, lineDeclaration } from "./line.js";
import { measure, measureDeclaration } from "./measure.js";
import { merge, mergeDeclaration } from "./merge.js";
import { clip, clipDeclaration } from "./clip.js";
import { mirror, mirrorDeclaration } from "./mirror.js";
import { normal, normalDeclaration } from "./normal.js";
import { blockBegin, blockBeginDeclaration, blockEnd, blockEndDeclaration, blockMeta, blockMetaDeclaration } from "./block.js";
import { nullOperation, nullDeclaration } from "./null.js";
import { polyBevelOperation, polyBevelDeclaration } from "./polybevel.js";
import { polyExtrudeOperation, polyExtrudeDeclaration } from "./polyextrude.js";
import { reverse, reverseDeclaration } from "./reverse.js";
import { testGeometry, testGeometryDeclaration } from "./testgeometry.js";
import { circle, circleDeclaration } from "./circle.js";
import { scatter, scatterDeclaration } from "./scatter.js";
import { sort, sortDeclaration } from "./sort.js";
import { sphere, sphereDeclaration } from "./sphere.js";
import { subdivide, subdivideDeclaration } from "./subdivide.js";
import { sweep, sweepDeclaration } from "./sweep.js";
import { switchOperation, switchDeclaration } from "./switch.js";
import { torus, torusDeclaration } from "./torus.js";
import { tube, tubeDeclaration } from "./tube.js";
import { uvProject, uvProjectDeclaration } from "./uvproject.js";
import { uvTransform, uvTransformDeclaration } from "./uvtransform.js";
import { xform, xformDeclaration } from "./xform.js";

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
export { uvProject, uvProjectDeclaration } from "./uvproject.js";
export { uvTransform, uvTransformDeclaration } from "./uvtransform.js";
export { xform, xformDeclaration } from "./xform.js";

/**
 * Every operation's declaration, in Tab menu order: plain data, no run functions.
 * The main thread builds node types and reads declarations from this list, so the
 * bundler leaves the operations and the snippet compiler to the cook worker (ADR 0024).
 * Same order as OPERATIONS (checked by a test).
 */
export const DECLARATIONS: readonly OperationDeclaration[] = [addDeclaration, attribCreateDeclaration, attribPromoteDeclaration, attribTransferDeclaration, attribWrangleDeclaration, blastDeclaration, blockBeginDeclaration, blockEndDeclaration, blockMetaDeclaration, boundDeclaration, boxDeclaration, circleDeclaration, clipDeclaration, copyToPointsDeclaration, curveDeclaration, divideDeclaration, fileDeclaration, fileCacheDeclaration, fuseDeclaration, gridDeclaration, groupCreateDeclaration, lineDeclaration, measureDeclaration, mergeDeclaration, mirrorDeclaration, normalDeclaration, nullDeclaration, polyBevelDeclaration, polyExtrudeDeclaration, reverseDeclaration, scatterDeclaration, sortDeclaration, sphereDeclaration, subdivideDeclaration, sweepDeclaration, switchDeclaration, testGeometryDeclaration, torusDeclaration, tubeDeclaration, uvProjectDeclaration, uvTransformDeclaration, xformDeclaration];

/** Every operation, in Tab menu order. */
export const OPERATIONS: readonly Operation[] = [add, attribCreate, attribPromote, attribTransfer, attribWrangle, blast, blockBegin, blockEnd, blockMeta, bound, box, circle, clip, copyToPoints, curve, divide, file, fileCache, fuse, grid, groupCreate, line, measure, merge, mirror, normal, nullOperation, polyBevelOperation, polyExtrudeOperation, reverse, scatter, sort, sphere, subdivide, sweep, switchOperation, testGeometry, torus, tube, uvProject, uvTransform, xform];

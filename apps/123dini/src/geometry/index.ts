// Public API of the geometry layer: the tables (points, vertices, primitives,
// detail), attributes, groups and pure helpers to build and read them.
// Standard JS only: no DOM, no WebGL, no other layer. See docs/ARCHITECTURE.md.
export { ATTRIBUTE_TYPES, attributeSize, isFloatAttributeType } from "./attributeType.js";
export type { EdgeGroupMap } from "./geometry.js";
export type { AttributeType, FloatAttributeType } from "./attributeType.js";
export { ELEMENT_CLASSES } from "./elementClass.js";
export type { ElementClass, GroupClass } from "./elementClass.js";
export {
  attributeFromRows,
  attributeRowCount,
  createAttribute,
  readAttributeRow,
  typeDefault,
} from "./attribute.js";
export type { Attribute, AttributeValue, FloatAttribute, IntAttribute, StringAttribute } from "./attribute.js";
export { createStringInterner, internStrings } from "./stringTable.js";
export type { StringInterner } from "./stringTable.js";
export {
  allClosed,
  elementCount,
  emptyGeometry,
  getAttribute,
  getGroup,
  groupTableOf,
  positions,
  tableOf,
} from "./geometry.js";
export type { AttributeMap, DetailTable, ElementTable, Geometry, GroupMap } from "./geometry.js";
export { geometryFromArrays } from "./geometryFromArrays.js";
export type { AttributeInput, GeometryArrays, GroupsInput } from "./geometryFromArrays.js";
export { withAttribute, withGroup, withoutAttribute } from "./withAttribute.js";
export { setAttributeValue } from "./setAttributeValue.js";
export { hashRandom } from "./random.js";
export { scatterPoints, type ScatterOptions } from "./scatter.js";
export { boxGeometry } from "./boxGeometry.js";
export { pointBounds, primitiveAreas, primitivePerimeters } from "./measure.js";
export { reorderPoints, reorderPrimitives, sortOrder } from "./reorder.js";
export { gatheredRows, promoteAttribute, type PromoteMethod } from "./promoteAttribute.js";
export { matchingNames, transferPointAttributes, transferWeights, type TransferOptions } from "./transferAttributes.js";
export { appendPoints } from "./appendPoints.js";
export { appendPrimitives } from "./appendPrimitives.js";
export { removeElements } from "./removeElements.js";
export { reversePrimitives } from "./reversePrimitives.js";
export { dividePolygons } from "./dividePolygons.js";
export type { DivideOptions } from "./dividePolygons.js";
export { fusePoints } from "./fusePoints.js";
export { polyExtrude } from "./polyExtrude.js";
export type { ExtrudeOptions } from "./polyExtrude.js";
export { mirrorGeometry, reflectionMatrix } from "./mirrorGeometry.js";
export type { MirrorOptions } from "./mirrorGeometry.js";
export { clipGeometry } from "./clipGeometry.js";
export type { ClipKeep, ClipOptions } from "./clipGeometry.js";
export { blendTable } from "./blendRows.js";
export { mixTable, rowMixBuilder } from "./mixRows.js";
export type { RowMix } from "./mixRows.js";
export { subdivide } from "./subdivide.js";
export type { SubdivideBoundary, SubdivideOptions } from "./subdivide.js";
export { polyBevel } from "./polyBevel.js";
export type { BevelOptions, BevelProfile } from "./polyBevel.js";
export { curveFrames, sectionsFromGeometry, sweepGeometry } from "./sweep.js";
export type { CurveFrames, SweepOptions, SweepSection } from "./sweep.js";
export type { FuseOptions, FuseResult } from "./fusePoints.js";
export { globMatch } from "./glob.js";
export { edgeLookup, edgesPattern, geometryEdges, maskedPairs, mergeEdgeGroups, normalizePairs, offsetEdgeGroups, pairRuns, remapEdgeGroups, withEdgeGroup } from "./edges.js";
export type { PairRuns } from "./edges.js";
export { edgePatternMask } from "./edgePattern.js";
export { edgeAngles } from "./edgeAngles.js";
export { pointNormals, polygonNormal, primitiveNormals } from "./polygonNormal.js";
export { triangulate, triangulateFacing, triangulatePolygon } from "./triangulate.js";
export { writeObj } from "./objFile.js";
export { readObj, type ObjReadResult } from "./objRead.js";
export { writeGlb } from "./glbFile.js";
export {
  computeDetailNormal,
  computePointNormals,
  computePrimitiveNormals,
  computeVertexNormals,
} from "./computeNormals.js";
export type { NormalOptions, NormalWeighting } from "./computeNormals.js";
export type { Triangulation } from "./triangulate.js";
export { isEveryElement, numbersPattern, patternMask } from "./groupPattern.js";
export { selectionFromPoints, selectionFromPrimitives } from "./elementSelection.js";
export type { ElementSelection } from "./elementSelection.js";
export type { RemovalMasks } from "./removeElements.js";
export { gatherAttribute, gatherGroup, gatherTable } from "./gatherRows.js";
export { checkGeometry } from "./checkGeometry.js";
export {
  pointFirstVertexIndex,
  pointPrimitiveIndex,
  primFirstVertex,
  primVertexCount,
  primVertexPoint,
  vertexPrimitiveIndex,
} from "./topology.js";
export { listItem, listItems, listLength, pointNeighbourLists, pointPrimitiveLists, pointVertexLists } from "./pointLists.js";
export type { ElementLists } from "./pointLists.js";
export {
  halfEdgeIndex,
  hedgeDstPoint,
  hedgeDstVertex,
  hedgeNext,
  hedgePrev,
  hedgeSrcPoint,
  isHalfEdge,
} from "./halfEdges.js";
export type { HalfEdgeIndex } from "./halfEdges.js";
export {
  cubeFixture,
  FIXTURE_NAMES,
  fixtureByName,
  gridFixture,
  linePointsFixture,
  quadFixture,
} from "./fixtures.js";
export type { FixtureName } from "./fixtures.js";
export { nearestPointsBruteForce } from "./nearestPoints.js";
export type { PointQuery } from "./nearestPoints.js";
export { nearestPointsInGrid, pointGrid } from "./pointGrid.js";
export type { PointGrid } from "./pointGrid.js";
export { polygonGeometry } from "./polygonGeometry.js";
export { mergeGeometries } from "./mergeGeometries.js";
export type { MergeResult } from "./mergeGeometries.js";
export { transformGeometry, transformPositions } from "./transformGeometry.js";
export { projectUvs, vertexUvBase } from "./uvProject.js";
export type { UvFrame, UvProjection, UvProjectOptions } from "./uvProject.js";
export { uvGeometry } from "./uvGeometry.js";
export type { UvGeometry } from "./uvGeometry.js";
export { copyGeometry, pointInstanceMatrices } from "./copyGeometry.js";
export {
  axisRotation,
  composeTransform,
  eulerRotation,
  frameRotation,
  IDENTITY,
  multiply,
  normalMatrix,
  quaternionRotation,
  ROTATE_ORDERS,
  scaling,
  TRANSFORM_ORDERS,
  translation,
} from "./transformMatrix.js";
export type { Matrix4, RotateOrder, TransformOrder, TransformParts, Vector3 } from "./transformMatrix.js";

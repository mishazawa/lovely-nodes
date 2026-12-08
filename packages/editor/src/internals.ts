// `@lovely-nodes/editor/internals`: the pieces the editor is built from (the
// pure planners, gesture steps and follow functions, the scene, drawing and
// geometry, the history model, keymap matching, the DOM widgets the screens
// open). No stability promise: any of it may change or go in any release,
// without a note in the changelog. What the main entry (`@lovely-nodes/editor`)
// exports is not repeated here.

export { LAYOUT_GAP_X, LAYOUT_LAYER_HEIGHT, arrangeNodes, autoLayout, layerNodes, layoutEveryNetwork, nodesIn } from "./auto-layout.js";
export { boxRect, boxSelection, nodesTouching } from "./box-select.js";
export { createClipboardIO } from "./clipboard-io.js";
export type { ClipboardIO, SystemClipboard } from "./clipboard-io.js";
export {
  boxAroundNodes,
  createNote,
  deleteItem,
  dropNodes,
  dropNote,
  moveItem,
  nextColour,
  nodeRect,
  resizeItem,
  setItemColour,
  setItemText,
  toggleCollapsed,
} from "./box-note-edits.js";
export { boxNoteKeyAction, dragItem, pressItem, releaseItem } from "./box-note-gestures.js";
export type { BoxNoteKeyInput, BoxNoteKeyResult } from "./box-note-gestures.js";
export { cancelDrag } from "./cancel-drag.js";
export {
  BOX_COLOURS,
  BOX_PADDING,
  BOX_TITLE_HEIGHT,
  EMPTY_BOXES_AND_NOTES,
  EMPTY_BOX_SIZE,
  EMPTY_NETWORK_ITEMS,
  ITEM_BUTTON_SIZE,
  MIN_ITEM_SIZE,
  NOTE_COLOURS,
  NOTE_LINE_HEIGHT,
  NOTE_SIZE,
  RESIZE_HANDLE_SIZE,
  boxAt,
  drawnBoxRect,
  drawnNoteRect,
  itemsIn,
  membersOf,
  notesOf,
  withItems,
} from "./boxes-notes.js";
export { followBoxesAndNotesEvents } from "./boxes-notes-follow.js";
export { followEvents } from "./follow-events.js";
export { BLOCK_PADDING, BLOCK_RADIUS, blockAreas, convexHull } from "./block-areas.js";
export type { SceneBlock } from "./block-areas.js";
export { barInlet, barOutlet, itemHitRegions, sceneItems } from "./boxes-notes-scene.js";
export type { ItemHit, ItemPart, SceneBox, SceneItems, SceneNote } from "./boxes-notes-scene.js";
export { collapseSelection } from "./collapse-selection.js";
export type { CollapseSelectionInput, SubnetEdit } from "./collapse-selection.js";
export { contextMenuItems, contextMenuPress, contextMenuSelection } from "./context-menu.js";
export type {
  ContextMenuAction,
  ContextMenuInput,
  ContextMenuItem,
  ContextMenuItemId,
  ContextMenuKeyAction,
  ContextMenuPress,
} from "./context-menu.js";
export { openContextMenu } from "./context-menu-dom.js";
export type { ContextMenu, ContextMenuOptions } from "./context-menu-dom.js";
export { chainBridge } from "./chain-bridge.js";
export { deleteSelectionCommands } from "./delete-selection.js";
export { dotOnWire } from "./dot-on-wire.js";
export { createSceneDrawer, type DrawFrame, type SceneDrawer } from "./draw-canvas.js";
export { drawRuns } from "./draw-runs.js";
export { iconReady, readyIcon } from "./node-icon.js";
export {
  DRAFT_LOOK,
  ICON_SIZE,
  MIN_TEXT_SCALE,
  PLANNED_LOOK,
  bodyLook,
  boxLabel,
  collapseMark,
  iconRect,
  lookKey,
  nameAt,
  nameRect,
  noteText,
  portNumberAt,
  problemColour,
  problemMark,
  resizeMark,
  showsText,
  sideNoteAt,
  wireLook,
} from "./draw-look.js";
export type { BodyLook, WireLook } from "./draw-look.js";
export { DEFAULT_PALETTE, PALETTE_VARIABLES, readPalette } from "./draw-palette.js";
export type { NetworkPalette, PaletteColour } from "./draw-palette.js";
export { backingSize, canvasTransform } from "./canvas-size.js";
export { hoverAt, hoverKey, hoveredNode, tooltipAt, type Hover } from "./view-hover.js";
export { CULL_MARGIN, curveBounds, rectsMeet, visibleArea, visibleItems } from "./scene-cull.js";
export { canDropOntoWire, dropOntoWireCommands, dropOntoWireTarget } from "./drop-onto-wire.js";
export { duplicateDrag } from "./duplicate-drag.js";
export { DUPLICATE_OFFSET, duplicateSelection } from "./duplicate-selection.js";
export type { DuplicateSelectionInput } from "./duplicate-selection.js";
export { topLevelCorner } from "./fragment.js";
export {
  FLAG_WIDTH,
  NODE_HEIGHT,
  NODE_WIDTH,
  PORT_HIT_RADIUS,
  PORT_RADIUS,
  MULTI_BAR_HEIGHT,
  WIRE_HIT_WIDTH,
  multiInputLayout,
  multiSlotOffset,
  portOffsetX,
} from "./geometry.js";
export { IDLE, NO_MODIFIERS, selectMode } from "./gesture.js";
export type { GestureContext, GestureResult, GestureState, Modifiers, SelectMode } from "./gesture.js";
export { gestureStateOf, withGestureOutcome } from "./gesture-outcome.js";
export type { GestureOutcome } from "./gesture-outcome.js";
export { EDITOR_SECTION_MIGRATIONS, fitEditorData } from "./editor-section.js";
export type { EditorSectionMigration } from "./editor-section.js";
export { diffEditorStates } from "./editor-diff.js";
export type { EditorDiff } from "./editor-diff.js";
export { editorDataOf, initialEditorState } from "./editor-state.js";
export { isNavigationIntent } from "./intents.js";
export {
  cancelledState,
  completionUndo,
  gestureBefore,
  gestureEntry,
  pointerDragOf,
  startGesture,
  steppedGesture,
  undoOfSent,
} from "./gesture-phases.js";
export { parmDragStep } from "./parm-drag-steps.js";
export type { ParmDragStepInput, ParmDragStepResult } from "./parm-drag-steps.js";
export { pointerStep } from "./pointer-steps.js";
export type { PointerStepInput, PointerStepResult } from "./pointer-steps.js";
export { reportRefusal } from "./refusal.js";
export { editorScene, editorSceneInput } from "./editor-scene.js";
export type { EditorSceneInput } from "./editor-scene.js";
export { intentStep } from "./intent-steps.js";
export type { StepInput, StepResult } from "./intent-steps.js";
export { keepsOverlayWidget } from "./overlay-widget.js";
export { withStepChanges } from "./step-changes.js";
export { entryOfStep, followHistoryRenames, putBackBoxes, putBackPositions } from "./history-entry.js";
export { extractContents } from "./extract-contents.js";
export type { ExtractContentsInput } from "./extract-contents.js";
export {
  EMPTY_HISTORY,
  boxesChange,
  canRedo,
  canUndo,
  deletedPositions,
  entryToRedo,
  entryToUndo,
  layoutChange,
  pushEntry,
  redone,
  restorePositions,
  undoRedoChanged,
  undone,
} from "./history.js";
export type { BoxesChange, BoxesPatch, History, HistoryEntry, LayoutChange, NetworkItemsPatch } from "./history.js";
export { historyNote, touchedNetworks } from "./history-note.js";
export { hitTest, wireUnder } from "./hit-test.js";
export { insertIntoWire } from "./insert-into-wire.js";
export type { InsertIntoWireInput, InsertIntoWirePlan } from "./insert-into-wire.js";
export { cutCommands, extendKnife, finishKnife, startKnife } from "./knife.js";
export { keyAction } from "./key-gestures.js";
export type { KeyAction } from "./key-gestures.js";
export {
  comboLabel,
  isHoldAction,
  isKeymapAction,
  keyLabel,
  matchKey,
  normalizeKey,
  parseCombo,
  platformOf,
  releasesHold,
  resolveKeymap,
} from "./keymap.js";
export type { KeyPress, Platform, ResolvedKeymap } from "./keymap.js";
export { ROW_GAP, followLayoutEvents, layoutBounds, nodeBoxAt, nodeRow, rectCentre, setPosition } from "./layout.js";
export {
  START_NAVIGATION,
  enterSubnet,
  followNavigation,
  goUp,
  isNetwork,
  jumpTo,
  nearestNetwork,
  pathBarItems,
  rememberView,
  subnetUnder,
  switchView,
  typesOfferedIn,
} from "./navigation.js";
export type { NetworkMove, PathBarItem } from "./navigation.js";
export { currentView, frameStep, hasCurrentView, moveStep, panStep, withView, zoomStep } from "./navigation-steps.js";
export { createPathBar } from "./path-bar.js";
export type { PathBar } from "./path-bar.js";
export { openItemTextEditor } from "./item-text-editor.js";
export type { ItemTextEditor, ItemTextEditorOptions } from "./item-text-editor.js";
export { panelEditCommands, parmFieldText, parseParmInput, plainParmValue, sameParmValue } from "./parm-edit.js";
export { parmSetCommands, parmValueOf, pastedParmValue, valueTemplateOf, valueWithoutExpression } from "./parm-paste.js";
export type { ParmPasteKind } from "./parm-paste.js";
export { parmContextMenu } from "./parm-context-menu.js";
export type { ParmContextRow, ParmMenuAction } from "./parm-context-menu.js";
export { openParmContextMenu } from "./parm-context-menu-dom.js";
export type { ParmContextMenu, ParmContextMenuOptions } from "./parm-context-menu-dom.js";
export type { PanelEdit } from "./parm-edit.js";
export { sameAdapterProblems, severityOf, worstSeverity } from "./adapter-problem.js";
export { FLOAT_SLIDER_STEPS, parmPanelModel, sliderOf } from "./parm-panel-model.js";
export type { PanelInput, PanelMenuOption, PanelParm, PanelSlider, ParmPanelModel } from "./parm-panel-model.js";
export {
  FLOAT_LADDER_RUNGS,
  INT_LADDER_RUNGS,
  LADDER_RUNG_HEIGHT,
  LADDER_STEP_PX,
  ladderRungs,
  moveLadder,
  openLadder,
  rungAt,
  rungDecimals,
  rungLabel,
  stepValue,
  valueDecimals,
} from "./parm-ladder.js";
export type { Ladder, LadderKind } from "./parm-ladder.js";
export { parmMenuRows, pickParmMenuItem } from "./parm-menu.js";
export type { ParmMenuRow } from "./parm-menu.js";
export { NOTHING_TO_PICK, openParmMenu } from "./parm-menu-dom.js";
export type { ParmMenu, ParmMenuOptions } from "./parm-menu-dom.js";
export { droppedNodePath, nodePickerRows, nodeTypeMatches, pickedNodePath } from "./node-picker.js";
export type { NodePickerRow } from "./node-picker.js";
export { openNodePicker } from "./node-picker-dom.js";
export type { NodePicker, NodePickerOptions } from "./node-picker-dom.js";
export { NODE_DROP_DATA, NODE_DROP_EVENT, NODE_DROP_SELECTOR } from "./node-drop.js";
export { colourPickCommands, hexComponents, swatchHex } from "./colour-swatch.js";
export { installParmPanelStyles, parmPanelCss } from "./parm-panel-styles.js";
export { cornerUnderCursor, pasteFragment } from "./paste-fragment.js";
export type { PasteInput, PasteResult } from "./paste-fragment.js";
export { pointerDown, pointerMove, pointerUp, wireDrop } from "./pointer-gestures.js";
export { chooseFreeInput, chooseInput, chooseOutput, wireSourceType } from "./port-choice.js";
export type { InputChoice, InputOccupancy } from "./port-choice.js";
export { EMPTY_SELECTION, sampleWire, scene, shortTypeName } from "./scene.js";
export type {
  HitRegion,
  InsertTarget,
  KnifeStroke,
  NodeRole,
  PreviousScene,
  Scene,
  SceneCurve,
  SceneInput,
  SceneMultiInput,
  SceneNode,
  ScenePort,
  SceneWire,
  SceneWireStroke,
  WireDraft,
  WireStroke,
} from "./scene.js";
export {
  segmentCrossesCurve,
  segmentCrossesPolyline,
  segmentEntersRect,
  segmentsIntersect,
  strokeCrossesCurve,
  strokeCrossesPolyline,
  strokeCrossesRect,
  wiresCrossed,
} from "./stroke-crossing.js";
export { graphWhileDragging, shakeLoose, shakeLooseCommands } from "./shake-loose.js";
export type { ShakenLoose } from "./shake-loose.js";
export { detectShake, startShake, trackShake } from "./shake.js";
export type { ShakeSample, ShakeTracker } from "./shake.js";
export { addNodes, followSelection, isSelected, removeNodes, selectNode, selectNodes, selectWire } from "./selection.js";
export { installNetworkViewStyles, networkViewCss } from "./styles.js";
export { tabCreate } from "./tab-create.js";
export type { TabCreateInput, TabCreateResult } from "./tab-create.js";
export { NO_TAB_FILTER, passesTabFilter, tabFilterOutputType, tabFilterThrough } from "./tab-filter.js";
export type { TabFilterInput, TabMenuFilter } from "./tab-filter.js";
export { openTabMenu } from "./tab-menu.js";
export type { TabMenu, TabMenuOptions } from "./tab-menu.js";
export { offersTools, stepHighlight, tabMenuItems } from "./tab-search.js";
export type { TabMenuItem, TabMenuToolItem, TabMenuTypeItem } from "./tab-search.js";
export { categoryPath, itemCategory, SUBMENU_OVERLAP, submenuPlacement, tabMenuLevel } from "./tab-tree.js";
export type { SubmenuPlacementInput, SubmenuSide, TabMenuRow, TabMenuSubmenu } from "./tab-tree.js";
export {
  FRAME_PADDING,
  MAX_FRAME_SCALE,
  MAX_SCALE,
  MIN_SCALE,
  frameView,
  initialView,
  panView,
  toNetwork,
  toScreen,
  zoomView,
} from "./view.js";
export type { View } from "./view.js";
export { extendWireStroke, finishWireStroke, startWireStroke } from "./wire-stroke.js";
export { planWireStroke, wireStrokeCommands } from "./wire-stroke-plan.js";
export type { WireStrokePlanInput } from "./wire-stroke-plan.js";

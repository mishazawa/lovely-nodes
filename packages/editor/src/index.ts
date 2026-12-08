// `@lovely-nodes/editor` (ADR 0019, "Public API"): the assembly, its building
// blocks, the types they speak in, scene file load and save, and the texts
// shown to the user. The pure planners, gesture steps, scene and drawing are
// in `@lovely-nodes/editor/internals`, with no stability promise.

// The assembly and its building blocks
export { mountEditor } from "./mount-editor.js";
export type { EditorGraphSource, MountEditorOptions, MountedEditor } from "./mount-editor.js";
export { createEditorStore } from "./editor-store.js";
export type { EditorDispatchResult, EditorListener, EditorNotification, EditorStore, EditorStoreOptions } from "./editor-store.js";
export { mountNetworkView } from "./network-view.js";
export type { NetworkView, NetworkViewOptions } from "./network-view.js";
export { mountParmPanel } from "./parm-panel.js";
export type { ChooseFile, EvaluateParm, FileChoiceRequest, ParmPanel, ParmPanelOptions } from "./parm-panel.js";

// Options
export { DEFAULT_KEYMAP } from "./keymap.js";
export type { HoldAction, KeyBinding, KeyCombo, Keymap, KeymapAction } from "./keymap.js";
export type { Refusal, RefusalListener, RefusedAction } from "./refusal.js";
export type { ParmPress, ParmPressListener } from "./parm-press.js";
export type { ParmMenuItem, ParmMenuItems } from "./parm-menu.js";
export { DEFAULT_SHAKE } from "./shake.js";
export type { ShakeOptions } from "./shake.js";

// Editor state, editor data, intents, events and the gesture
export type { EditorState, Overlay, TextEditorTarget } from "./editor-state.js";
export type { Intent, IntentType, OneShotIntent, ParmDragIntent, PointerIntent, PointerMode, PointerModifiers } from "./intents.js";
export type { EditorEvent } from "./editor-diff.js";
export type { Gesture, GestureBefore, GestureDrag, ParmDrag } from "./gesture-phases.js";
export type { Drag } from "./gesture.js";
export type { Point, Rect } from "./geometry.js";
export type { Layout } from "./layout.js";
export type { BoxesAndNotes, NetworkBox, NetworkBoxesAndNotes, NetworkItemRef, StickyNote } from "./boxes-notes.js";
export type { Navigation, ViewMemory, ViewTransform } from "./navigation.js";
export type { ViewportSize } from "./view.js";
export type { Selection } from "./scene.js";

// Scene file load and save, editor data, and the clipboard fragment `fragment/paste` takes
export { loadSceneFile, saveSceneFile } from "./scene-file.js";
export type { SceneFile, SceneLoadResult } from "./scene-file.js";
export { EDITOR_SECTION_VERSION, EMPTY_EDITOR_DATA, parseEditorSection, saveEditorSection } from "./editor-section.js";
export type { EditorData, EditorSection, EditorSectionError, EditorSectionResult, NetworkItemsDocument } from "./editor-section.js";
export { copyFragment, fragmentText, parseFragment } from "./fragment.js";
export type { Fragment } from "./fragment.js";
export type { NodeTool } from "./node-tool.js";
export type { NodeIcon } from "./node-icon.js";

// Texts shown to the user
export { describePlanError } from "./describe-plan-error.js";
export { describeProblem, type ExpressionUnsupported } from "./describe-problem.js";

// Problems the host supplies (`editorStore.setProblems`) and what the editor shows on a node
export type { AdapterProblem, EditorProblem, ProblemSeverity } from "./adapter-problem.js";

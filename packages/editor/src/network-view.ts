import { isValidName, nameOf, validate, type Command, type Graph, type NodeTypeRef, type Path, type Problem } from "@lovely-nodes/core";
import { boxRect } from "./box-select.js";
import { cancelDrag } from "./cancel-drag.js";
import { createClipboardIO } from "./clipboard-io.js";
import { setItemText } from "./box-note-edits.js";
import { boxNoteKeyAction } from "./box-note-gestures.js";
import { BOX_TITLE_HEIGHT, itemsIn, sameItem, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import { collapseSelection, type SubnetEdit } from "./collapse-selection.js";
import { contextMenuItems, contextMenuPress, type ContextMenuItem } from "./context-menu.js";
import { openContextMenu, type ContextMenu } from "./context-menu-dom.js";
import { describePlanError } from "./describe-plan-error.js";
import { dotOnWire } from "./dot-on-wire.js";
import { drawScene } from "./draw-svg.js";
import { duplicateDrag } from "./duplicate-drag.js";
import { duplicateSelection } from "./duplicate-selection.js";
import type { EditorHistory } from "./editor-history.js";
import type { EditorState } from "./editor-state.js";
import type { EditorStore } from "./editor-store.js";
import { copyFragment, fragmentText, parseFragment } from "./fragment.js";
import { FLAG_WIDTH, NODE_HEIGHT, type Point } from "./geometry.js";
import type { Drag, GestureContext, GestureResult, GestureState } from "./gesture.js";
import { gestureStateOf, withGestureOutcome } from "./gesture-outcome.js";
import { extractContents } from "./extract-contents.js";
import { boxesChange, deletedPositions, layoutChange, restorePositions } from "./history.js";
import { hitTest } from "./hit-test.js";
import { openItemTextEditor, type ItemTextEditor } from "./item-text-editor.js";
import { historyNote } from "./history-note.js";
import { keyAction } from "./key-gestures.js";
import {
  isHoldAction,
  matchKey,
  platformOf,
  releasesHold,
  resolveKeymap,
  type HoldAction,
  type KeyPress,
  type Keymap,
  type KeymapAction,
} from "./keymap.js";
import type { Layout } from "./layout.js";
import { enterSubnet, goUp, jumpTo, subnetUnder, typesOfferedIn, type NetworkMove } from "./navigation.js";
import { currentView, frameStep, hasCurrentView, moveStep, panStep, zoomStep } from "./navigation-steps.js";
import { createPathBar } from "./path-bar.js";
import { panelEditCommands } from "./parm-edit.js";
import { cornerUnderCursor, pasteFragment, type PasteResult } from "./paste-fragment.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { graphWhileDragging } from "./shake-loose.js";
import { DEFAULT_SHAKE, type ShakeOptions } from "./shake.js";
import { scene, type Scene, type Selection } from "./scene.js";
import { installNetworkViewStyles } from "./styles.js";
import { tabCreate, type TabCreateResult } from "./tab-create.js";
import { tabFilterOutputType, tabFilterThrough } from "./tab-filter.js";
import { openTabMenu, type TabMenu } from "./tab-menu.js";
import { toNetwork, toScreen } from "./view.js";

export type NetworkViewOptions = {
  /** The element the view fills; it gets the `ln-network` class and an `<svg>` child. */
  readonly element: HTMLElement;
  /**
   * The editor store the view draws and changes: positions, boxes and notes,
   * the current network and its view, the selection. The graph and the node
   * types come from it too.
   */
  readonly editorStore: EditorStore;
  /** The editor's one undo history; every graph change and node move of the view goes through it. */
  readonly history: EditorHistory;
  /**
   * Key bindings that replace the defaults of the actions they name (see
   * `DEFAULT_KEYMAP`); `Mod` is Cmd on macOS and Ctrl elsewhere. A combo that
   * cannot be read throws here.
   */
  readonly keymap?: Keymap;
  /**
   * When dragging counts as a shake that takes nodes out of their chain;
   * given fields replace those of `DEFAULT_SHAKE` (3 reversals of at least
   * 20 screen px within 600 ms).
   */
  readonly shake?: Partial<ShakeOptions>;
};

export type NetworkView = {
  /** Makes `network` (the root or a subnet) current, as the path bar does; selects as `jumpTo` says. */
  readonly goToNetwork: (network: Path) => void;
  readonly getScene: () => Scene;
  /** Frames every node of the current network, as the H key does. */
  readonly frameAll: () => void;
  /** Collapses the selection into a new subnet, as Shift+C does; a refusal shows a note. */
  readonly collapseSelection: () => void;
  /** Replaces the subnet at `path` with its children, which become the selection; a refusal shows a note. */
  readonly extractSubnet: (path: Path) => void;
  /** Removes listeners and the svg. */
  readonly destroy: () => void;
};

/** Wheel delta (pixels) to zoom factor: one notch of ~100 px zooms ~20 %. */
const WHEEL_ZOOM_RATE = 0.002;
/** Two presses on one subnet within this many milliseconds are a double-click. */
const DOUBLE_CLICK_MS = 400;
/** How long a transient note (an undo elsewhere, a refused collapse) stays up. */
const NOTE_MS = 3000;

/**
 * The stateful edge of the network view over an editor store: draws the
 * store's state after every notification of it, and feeds pointer and key
 * events to the pure gesture and navigation steps, writing what they change
 * back to the editor store. The drag in progress, the held key and raw input
 * stay here. Each gesture that changes the graph is dispatched through the
 * editor history as one entry, and so is each node move.
 */
export function mountNetworkView(options: NetworkViewOptions): NetworkView {
  const { element, editorStore, history } = options;
  const { store, types } = editorStore;
  const document = element.ownerDocument;
  const window = document.defaultView;
  if (window === null) throw new Error("mountNetworkView: element is not in a window");
  const keymap = resolveKeymap(options.keymap, platformOf(window.navigator.platform || window.navigator.userAgent));
  const shake: ShakeOptions = { ...DEFAULT_SHAKE, ...options.shake };
  installNetworkViewStyles(document);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const pathBar = createPathBar(
    document,
    (network) => goToNetwork(network),
    () => navigate(goUp(store.getGraph(), network())),
  );
  element.classList.add("ln-network");
  element.tabIndex = 0;
  /** A short transient message over the view's bottom-left corner. */
  const note = document.createElement("div");
  note.className = "ln-toast";
  note.hidden = true;
  note.setAttribute("role", "status");
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  element.append(pathBar.element, svg, note);

  /** What the pointer is dragging; kept here until the gesture moves into the editor store. */
  let drag: Drag | null = null;
  /** The knife or wire-stroke key held right now, if any. */
  let hold: HoldAction | null = null;
  /** Boxes and notes when the current pointer gesture began; what its history entry goes back to. */
  let boxesAtPress: BoxesAndNotes = state().boxes;
  let itemEditor: ItemTextEditor | null = null;
  /** The last primary press on an editable part of a box or note, to tell a double-click. */
  let lastItemPress: { item: NetworkItemRef; time: number } | null = null;
  let gesturePointer: number | null = null;
  /** The graph `problems` were computed for. */
  let validated: Graph | null = null;
  let problems: readonly Problem[] = [];
  let current: Scene = buildScene();
  drawCurrent();

  let pan: { pointerId: number; last: Point } | null = null;
  let spaceHeld = false;
  let hovered = false;
  /** The pointer's last position over the view, in its pixels; where the Tab menu opens. */
  let lastPointer: Point | null = null;
  let tabMenu: TabMenu | null = null;
  /** The node context menu, while it is open. */
  let contextMenu: ContextMenu | null = null;
  /** The last primary press on a subnet, to tell a double-click. */
  let lastPress: { path: Path; time: number } | null = null;
  /** True while an Alt+drag duplicate is under way: its create and its move are one history entry. */
  let duplicating = false;
  /** The selection when an Alt+drag duplicate began; Esc gives it back. */
  let selectionBeforeDuplicate: Selection = state().selection;
  // navigator.clipboard is missing outside secure contexts, whatever the DOM types say.
  const systemClipboard: Clipboard | undefined = window.navigator.clipboard ?? undefined;
  const clipboard = createClipboardIO(systemClipboard);

  function state(): EditorState {
    return editorStore.getState();
  }

  function network(): Path {
    return state().navigation.network;
  }

  /** The gesture state the pure steps read: the store's selection with the drag and hold key held here. */
  function gesture(): GestureState {
    return gestureStateOf(state(), drag, hold);
  }

  /**
   * Writes `edit` to the editor store; its notification redraws. When `edit`
   * changed nothing there is no notification, so the view redraws itself (the
   * drag held here may have changed).
   */
  function change(edit: (state: EditorState) => EditorState): void {
    const before = state();
    editorStore.update(edit);
    if (state() === before) render();
  }

  function setLayout(layout: Layout): void {
    change((now) => (now.layout === layout ? now : { ...now, layout }));
  }

  /** Computes the scene from the editor state, the graph and the drag in progress. */
  function buildScene(): Scene {
    const now = state();
    const storeGraph = store.getGraph();
    if (storeGraph !== validated) {
      problems = validate(storeGraph, types);
      validated = storeGraph;
    }
    // A drag shaken loose shows its wires gone (and the chain healed) until release.
    const graph = graphWhileDragging(gesture(), storeGraph);
    const wireDraft = drag?.kind === "wire" ? drag.draft : null;
    const box = drag?.kind === "box" ? boxRect(drag.origin, drag.pointer) : null;
    const knife = drag?.kind === "knife" ? { stroke: drag.stroke, cut: drag.cut } : null;
    const wireStroke = drag?.kind === "wireStroke" ? { stroke: drag.stroke, visited: drag.visited, wires: drag.wires } : null;
    return scene({
      graph,
      types,
      layout: now.layout,
      view: currentView(now),
      selection: now.selection,
      problems,
      wireDraft,
      box,
      boxes: now.boxes,
      selectedItem: now.selectedItem,
      insertTarget: drag?.kind === "nodes" ? drag.insert : null,
      knife,
      wireStroke,
    });
  }

  function drawCurrent(): void {
    drawScene(svg, current);
    pathBar.show(network());
  }

  function render(): void {
    current = buildScene();
    drawCurrent();
  }

  function frameAll(): void {
    current = buildScene();
    const bounds = current.bounds;
    const rect = svg.getBoundingClientRect();
    change((now) => frameStep(now, bounds, { width: rect.width, height: rect.height }));
  }

  /** Makes `move.network` current and selects what the move says; a network seen for the first time is framed on its notification. */
  function navigate(move: NetworkMove | null): void {
    if (move === null || drag !== null) return;
    tabMenu?.close();
    contextMenu?.close();
    change((now) => moveStep(now, move));
  }

  function showNote(text: string, isProblem = false): void {
    note.textContent = text;
    note.classList.toggle("ln-problem", isProblem);
    note.hidden = false;
    if (noteTimer !== null) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note.hidden = true;
      noteTimer = null;
    }, NOTE_MS);
  }

  /**
   * Dispatches a collapse or extract as one history entry with its positions, then
   * places the nodes and selects what the edit says. The positions are put in again
   * after the dispatch, since following its renames carries the old ones along.
   */
  function applySubnetEdit(edit: SubnetEdit): void {
    if (drag !== null) return;
    if (!edit.ok) {
      showNote(describePlanError(edit.error), true);
      return;
    }
    const previous = state().layout;
    setLayout(restorePositions(previous, edit.layout.after));
    const before = state().boxes;
    // Reparenting drops box memberships, extract drops the subnet's own boxes and notes: undo puts them back.
    const result = history.dispatch(edit.commands, edit.layout, () => boxesChange(before, state().boxes));
    if (!result.ok) {
      setLayout(previous);
      console.warn("lovely-nodes: subnet edit refused", result.error);
      showNote("That change was refused", true);
      return;
    }
    setGesture({ selection: edit.selection, drag: null }, restorePositions(state().layout, edit.layout.after));
  }

  function collapseCurrentSelection(): void {
    applySubnetEdit(collapseSelection({ graph: store.getGraph(), types, selection: state().selection, layout: state().layout }));
  }

  function extractSubnet(path: Path): void {
    applySubnetEdit(extractContents({ graph: store.getGraph(), types, path, layout: state().layout }));
  }

  function goToNetwork(target: Path): void {
    navigate(jumpTo(store.getGraph(), network(), target));
  }

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = svg.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function networkPoint(event: { clientX: number; clientY: number }): Point {
    return toNetwork(currentView(state()), localPoint(event));
  }

  /**
   * Takes a gesture state: the drag (and the hold key, when `next` names one)
   * stay here; the selection and the selected box or note (none unless `next`
   * names one) go to the editor store with `layout` and `boxes` when given.
   */
  function setGesture(next: GestureState, layout?: Layout, boxes?: BoxesAndNotes): void {
    drag = next.drag;
    if (next.hold !== undefined) hold = next.hold;
    change((now) => withGestureOutcome(now, { gesture: next, layout, boxes }));
  }

  /** Applies a gesture step: new state, layout and boxes, then its transaction (if any). */
  function applyGesture(result: GestureResult): void {
    setGesture(result.state, result.layout, result.boxes);
    if (result.transaction !== null) dispatch(result.transaction);
  }

  /**
   * Dispatches through the history; a delete also records the deleted nodes'
   * positions, and the boxes and notes as they were before the events were
   * followed (memberships a delete or reparent dropped), so undo restores both.
   */
  function dispatch(commands: readonly Command[]): void {
    const before = state().boxes;
    const result = history.dispatch(commands, deletedPositions(state().layout, commands), () => boxesChange(before, state().boxes));
    if (!result.ok) console.warn("lovely-nodes: gesture refused", result.error);
  }

  function gestureContext(): GestureContext {
    const now = state();
    return { graph: store.getGraph(), scene: current, layout: now.layout, boxes: now.boxes, types, shake };
  }

  const unsubscribe = editorStore.subscribe((notification) => {
    if (notification.events.some((event) => event.type === "graph:replaced")) dropLocalState();
    // A network shown for the first time (entered, gone up to, loaded) is framed; its notification redraws.
    if (!hasCurrentView(state())) {
      frameAll();
      return;
    }
    render();
  });

  /** A whole graph swapped in: the drag, the menus and the in-place editor of the old one go. */
  function dropLocalState(): void {
    if (gesturePointer !== null && svg.hasPointerCapture(gesturePointer)) svg.releasePointerCapture(gesturePointer);
    gesturePointer = null;
    drag = null;
    if (duplicating) {
      duplicating = false;
      history.close();
    }
    lastPress = null;
    lastItemPress = null;
    tabMenu?.close();
    contextMenu?.close();
    itemEditor?.close();
  }

  const unsubscribeHistory = history.subscribe((step) => {
    if (step.kind !== "undo" && step.kind !== "redo" && step.kind !== "discard") return;
    // The editor store has followed the step's graph change already; put back what the entry kept.
    editorStore.update((now) => {
      const layout = restorePositions(now.layout, step.positions);
      const boxes = step.boxes ?? now.boxes;
      return layout === now.layout && boxes === now.boxes ? now : { ...now, layout, boxes };
    });
    // The editor store has already moved the view up if the current network is gone.
    const text = historyNote(step, network());
    if (text !== null) showNote(text);
  });

  function onPointerDown(event: PointerEvent): void {
    const middle = event.button === 1;
    const primary = event.button === 0;
    if (!middle && !primary) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    if (pan !== null || gesturePointer !== null) return;
    // With the knife or wire-stroke key held the press starts that stroke wherever it lands:
    // no double-click, no Alt+drag duplicate, no Alt+click dot.
    const stroke = primary && !spaceHeld && (hold === "knife" || hold === "wireStroke");
    if (primary && !spaceHeld && !stroke && isDoubleClickOnItem(event)) return;
    svg.setPointerCapture(event.pointerId);
    if (middle || spaceHeld) {
      pan = { pointerId: event.pointerId, last: localPoint(event) };
      element.classList.add("ln-panning");
      return;
    }
    if (!stroke && isDoubleClickOnSubnet(event)) {
      svg.releasePointerCapture(event.pointerId);
      return;
    }
    gesturePointer = event.pointerId;
    // Cmd on macOS; Ctrl stands in for it elsewhere.
    const modifiers = { shift: event.shiftKey, command: event.metaKey || event.ctrlKey };
    boxesAtPress = state().boxes;
    if (event.altKey && primary && !stroke) {
      const duplicate = duplicateDrag(gesture(), gestureContext(), types, network(), networkPoint(event));
      if (duplicate !== null) {
        selectionBeforeDuplicate = state().selection;
        history.open("duplicate");
        duplicating = true;
        applyGesture(duplicate);
        return;
      }
      // Alt+click on a wire inserts a dot there.
      const dot = dotOnWire(gestureContext(), types, network(), networkPoint(event));
      if (dot !== null) {
        svg.releasePointerCapture(event.pointerId);
        gesturePointer = null;
        dispatchCreate(dot, "lovely-nodes: dot insert refused");
        return;
      }
    }
    applyGesture(pointerDown(gesture(), gestureContext(), networkPoint(event), modifiers));
    // A box or note toggled or recoloured by the press: one entry, right away.
    if (drag === null) history.record(null, boxesChange(boxesAtPress, state().boxes));
  }

  function onPointerMove(event: PointerEvent): void {
    lastPointer = localPoint(event);
    if (gesturePointer === event.pointerId && drag !== null) {
      applyGesture(pointerMove(gesture(), gestureContext(), networkPoint(event), pointerModifiers(event), event.timeStamp));
      return;
    }
    if (pan === null || event.pointerId !== pan.pointerId) return;
    const point = localPoint(event);
    const last = pan.last;
    pan = { pointerId: pan.pointerId, last: point };
    change((now) => panStep(now, point.x - last.x, point.y - last.y));
  }

  function onPointerUp(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      const ended = drag;
      const result = pointerUp(gesture(), gestureContext(), networkPoint(event), pointerModifiers(event));
      if (ended?.kind === "nodes" && result.transaction !== null) {
        dropOntoWire(ended.start, ended.paths, result);
        endDuplicate();
        return;
      }
      applyGesture(result);
      const now = state();
      // The whole set moved together (joining or leaving boxes): one history entry.
      if (ended?.kind === "nodes") history.record(layoutChange(ended.start, now.layout, ended.paths), boxesChange(boxesAtPress, now.boxes));
      // A box with its nodes and notes, or a note, moved or resized: one entry.
      if (ended?.kind === "item") {
        history.record(layoutChange(ended.start, now.layout, Object.keys(ended.start)), boxesChange(ended.startBoxes, now.boxes));
      }
      endDuplicate();
      return;
    }
    endPan(event);
  }

  /**
   * A node drag that ends in commands (shaken loose, dropped onto a wire, or
   * both): the move and the commands are one history entry.
   */
  function dropOntoWire(start: Layout, paths: readonly Path[], result: GestureResult): void {
    setGesture(result.state, result.layout, result.boxes);
    const before = boxesAtPress;
    const move = layoutChange(start, state().layout, paths);
    const outcome = history.dispatch(result.transaction ?? [], move, () => boxesChange(before, state().boxes));
    if (!outcome.ok) {
      console.warn("lovely-nodes: shake or drop onto a wire refused", outcome.error);
      history.record(move, boxesChange(before, state().boxes));
    }
  }

  /** A cancelled gesture is dropped without a transaction. */
  function onPointerCancel(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      applyGesture(cancelDrag(gesture(), gestureContext()));
      endDuplicate();
      return;
    }
    endPan(event);
  }

  /**
   * Esc while a pointer gesture is under way: drops it as a pointer cancel
   * does (moved nodes go back, nothing is recorded) and lets go of the
   * pointer, so its release does nothing. An Alt+drag duplicate is undone
   * too, and the selection from before it comes back.
   */
  function cancelPointerGesture(): void {
    if (gesturePointer === null) return;
    const pointer = gesturePointer;
    gesturePointer = null;
    if (svg.hasPointerCapture(pointer)) svg.releasePointerCapture(pointer);
    applyGesture(cancelDrag(gesture(), gestureContext()));
    if (!duplicating) return;
    duplicating = false;
    history.close();
    history.undo();
    setGesture({ selection: selectionBeforeDuplicate, drag: null });
  }

  /** Closes the history entry an Alt+drag duplicate opened. */
  function endDuplicate(): void {
    if (!duplicating) return;
    duplicating = false;
    history.close();
  }

  function endPan(event: PointerEvent): void {
    if (pan === null || event.pointerId !== pan.pointerId) return;
    pan = null;
    element.classList.remove("ln-panning");
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    const at = localPoint(event);
    change((now) => zoomStep(now, at, Math.exp(-pixels * WHEEL_ZOOM_RATE)));
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!hovered && document.activeElement !== element) return;
    // The Tab menu's search and the in-place text editor keep their keys.
    if (isTyping(event.target)) return;
    const action = matchKey(keyPress(event), keymap);
    if (action !== null) {
      event.preventDefault();
      runKeyAction(action);
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      if (!spaceHeld) {
        spaceHeld = true;
        element.classList.add("ln-pan-ready");
      }
    }
  }

  function runKeyAction(action: KeymapAction): void {
    if (action === "cancel") {
      cancelPointerGesture();
      return;
    }
    if (isHoldAction(action)) {
      // The knife and the wire stroke read it on the next press.
      hold = action;
      return;
    }
    if (action === "frame") {
      frameAll();
      return;
    }
    // Undo or a delete in the middle of a drag would pull the graph from under it.
    if (drag !== null) return;
    if (boxNoteKey(action)) return;
    const result = keyAction(action, state().selection, store.getGraph(), network());
    if (result === null) return;
    if (result.kind === "undo") history.undo();
    else if (result.kind === "redo") history.redo();
    else if (result.kind === "tab-menu") openMenu();
    else if (result.kind === "enter") navigate(enterSubnet(store.getGraph(), result.path));
    else if (result.kind === "up") navigate(goUp(store.getGraph(), network()));
    else if (result.kind === "copy") copySelection();
    else if (result.kind === "cut") {
      copySelection();
      dispatch(result.commands);
    } else if (result.kind === "paste") void paste();
    else if (result.kind === "collapse") collapseCurrentSelection();
    else if (result.kind === "select") setGesture({ selection: result.selection, drag: null });
    else dispatch(result.commands);
  }

  function copySelection(): void {
    const now = state();
    const fragment = copyFragment(store.getGraph(), now.layout, now.navigation.network, now.selection.nodes);
    if (fragment !== null) clipboard.write(fragmentText(fragment));
  }

  /** The pointer in network space, or the middle of the view when the pointer is elsewhere. */
  function cursorPoint(): Point {
    const rect = svg.getBoundingClientRect();
    const at = hovered && lastPointer !== null ? lastPointer : { x: rect.width / 2, y: rect.height / 2 };
    return toNetwork(currentView(state()), at);
  }

  /** Pastes the clipboard under the cursor as one entry and selects it; text that is not a fragment is ignored. */
  async function paste(): Promise<void> {
    const text = await clipboard.read();
    const fragment = parseFragment(text, types);
    if (fragment === null || drag !== null) return;
    const result = pasteFragment({
      graph: store.getGraph(),
      types,
      fragment,
      network: network(),
      layout: state().layout,
      corner: cornerUnderCursor(fragment, cursorPoint()),
    });
    if (result !== null) dispatchPaste(result, "paste");
  }

  /**
   * Dispatches a planned paste or duplicate as one entry with the pasted nodes'
   * positions, and selects them. The positions go to the editor store before
   * the dispatch, so the new nodes are never auto-laid out.
   */
  function dispatchPaste(result: PasteResult, what: string): void {
    const previousLayout = state().layout;
    setLayout(result.layout);
    const placed = Object.keys(result.layout).filter((path) => result.layout[path] !== previousLayout[path]);
    const outcome = history.dispatch(result.transaction, layoutChange(previousLayout, result.layout, placed));
    if (!outcome.ok) {
      setLayout(previousLayout);
      console.warn(`lovely-nodes: ${what} refused`, outcome.error);
      return;
    }
    setGesture({ selection: result.selection, drag: null });
  }

  /** The context menu's Duplicate: the selection copied beside itself, one entry. */
  function duplicateCurrentSelection(): void {
    if (drag !== null) return;
    const now = state();
    const result = duplicateSelection({
      graph: store.getGraph(),
      types,
      network: now.navigation.network,
      layout: now.layout,
      paths: now.selection.nodes,
    });
    if (result !== null) dispatchPaste(result, "duplicate");
  }

  /** Network box, sticky note, and delete on a selected box or note: one history entry each. Returns true when handled. */
  function boxNoteKey(action: KeymapAction): boolean {
    const now = state();
    const result = boxNoteKeyAction(action, {
      selection: now.selection,
      item: now.selectedItem,
      boxes: now.boxes,
      layout: now.layout,
      network: now.navigation.network,
      at: cursorPoint(),
    });
    if (result === null) return false;
    history.record(null, boxesChange(now.boxes, result.boxes));
    change((latest) => ({ ...latest, boxes: result.boxes, selectedItem: result.item }));
    return true;
  }

  /**
   * Double-click on a box's title bar or a note edits its title or text in
   * place (one history entry). Detected from presses, as for subnets: every
   * press redraws, so the browser never fires `dblclick`.
   */
  function isDoubleClickOnItem(event: PointerEvent): boolean {
    const hit = itemEditor === null ? hitTest(current, networkPoint(event)) : null;
    const editable = hit !== null && hit.kind === "item" && (hit.item.type === "note" ? hit.part === "body" : hit.part === "title");
    const item = editable ? hit.item : null;
    const previous = lastItemPress;
    lastItemPress = item === null ? null : { item, time: event.timeStamp };
    if (item === null || previous === null || !sameItem(previous.item, item) || event.timeStamp - previous.time > DOUBLE_CLICK_MS) {
      return false;
    }
    lastItemPress = null;
    editItemText(item);
    return true;
  }

  function editItemText(item: NetworkItemRef): void {
    const itemNetwork = network();
    const items = itemsIn(state().boxes, itemNetwork);
    const box = item.type === "box" ? items.boxes[item.id] : undefined;
    const note = item.type === "note" ? items.notes[item.id] : undefined;
    const area = box !== undefined ? { ...box.rect, height: BOX_TITLE_HEIGHT } : note?.rect;
    if (area === undefined) return;
    const view = currentView(state());
    const corner = toScreen(view, { x: area.x, y: area.y });
    itemEditor = openItemTextEditor({
      container: element,
      rect: { x: corner.x, y: corner.y, width: area.width * view.scale, height: Math.max(BOX_TITLE_HEIGHT, area.height * view.scale) },
      multiline: item.type === "note",
      value: box?.title ?? note?.text ?? "",
      onCommit: (text) => {
        const boxes = state().boxes;
        const next = setItemText(boxes, itemNetwork, item, text);
        history.record(null, boxesChange(boxes, next));
        change((latest) => (latest.boxes === next ? latest : { ...latest, boxes: next }));
      },
      onClose: () => {
        itemEditor = null;
        element.focus({ preventScroll: true });
      },
    });
  }

  /** The modifiers a pointer step reads; Cmd on macOS, Ctrl stands in for it elsewhere. */
  function pointerModifiers(event: PointerEvent): { shift: boolean; command: boolean } {
    return { shift: event.shiftKey, command: event.metaKey || event.ctrlKey };
  }

  /**
   * Opens the Tab menu at `point` (the svg's pixels; a right-click's), else at
   * the pointer, or in the middle of the view when the pointer is elsewhere.
   */
  function openMenu(point?: Point): void {
    if (tabMenu !== null) return;
    contextMenu?.close();
    const rect = svg.getBoundingClientRect();
    const at = point ?? (hovered && lastPointer !== null ? lastPointer : { x: rect.width / 2, y: rect.height / 2 });
    const graph = store.getGraph();
    const now = state();
    const inNetwork = now.navigation.network;
    tabMenu = openTabMenu({
      container: element,
      at: inElement(at),
      types: typesOfferedIn(types, graph, inNetwork),
      outputType: tabFilterOutputType({ graph, types, selection: now.selection, network: inNetwork }),
      through: tabFilterThrough({ graph, types, selection: now.selection, network: inNetwork }),
      onPick: (nodeType) => createFromMenu(nodeType, toNetwork(currentView(state()), at)),
      onClose: () => {
        tabMenu = null;
        element.focus({ preventScroll: true });
      },
    });
  }

  /** A point in the svg's pixels in the element's: the menus are placed in the element, which has the path bar above the svg. */
  function inElement(point: Point): Point {
    const rect = svg.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return { x: point.x + rect.left - box.left, y: point.y + rect.top - box.top };
  }

  /**
   * Right-click: the node context menu on a node, the Tab menu at the click on
   * empty space, nothing elsewhere. The browser's own menu never shows over
   * the view. Ignored while a drag, a knife stroke or a pan is under way.
   */
  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    // A knife or wire stroke is a drag too, so this covers it.
    if (gesturePointer !== null || pan !== null || drag !== null) return;
    element.focus({ preventScroll: true });
    tabMenu?.close();
    contextMenu?.close();
    const point = localPoint(event);
    const selection = state().selection;
    const press = contextMenuPress(current, selection, toNetwork(currentView(state()), point));
    if (press.kind === "tab-menu") {
      // A selected wire is dropped first, so the menu creates at the click rather than inserting into the wire.
      if (press.selection !== selection) setGesture({ selection: press.selection, drag: null });
      openMenu(point);
      return;
    }
    if (press.kind === "none") return;
    setGesture({ selection: press.selection, drag: null });
    const items = contextMenuItems({
      graph: store.getGraph(),
      types,
      layout: state().layout,
      path: press.path,
      selection: press.selection,
      keymap,
    });
    contextMenu = openContextMenu({
      container: element,
      at: inElement(point),
      items,
      onPick: runMenuItem,
      isCancel: (key) => matchKey(keyPress(key), keymap) === "cancel",
      onClose: () => {
        contextMenu = null;
        element.focus({ preventScroll: true });
      },
    });
  }

  /** Runs a context menu item: the same transaction as its key; a greyed item only shows why. */
  function runMenuItem(item: ContextMenuItem): void {
    if (!item.enabled) {
      if (item.note !== null) showNote(item.note, true);
      return;
    }
    if (drag !== null) return;
    const action = item.action;
    switch (action.kind) {
      case "key":
        runKeyAction(action.action);
        return;
      case "transaction":
        dispatch(action.commands);
        return;
      case "rename":
        renameInPlace(action.path);
        return;
      case "duplicate":
        duplicateCurrentSelection();
        return;
      case "extract":
        extractSubnet(action.path);
        return;
    }
  }

  /** Rename…: the in-place text editor over the node's name; keeping it renames the node in one entry. */
  function renameInPlace(path: Path): void {
    const node = current.nodes.find((candidate) => candidate.path === path);
    if (node === undefined || itemEditor !== null) return;
    const dot = node.shape === "dot";
    const left = dot ? node.box.x : node.box.x + FLAG_WIDTH;
    const width = dot ? 0 : node.box.width - 2 * FLAG_WIDTH;
    const view = currentView(state());
    const corner = inElement(toScreen(view, { x: left, y: node.box.y }));
    itemEditor = openItemTextEditor({
      container: element,
      rect: { x: corner.x, y: corner.y, width: Math.max(120, width * view.scale), height: Math.max(NODE_HEIGHT * view.scale, 22) },
      multiline: false,
      value: nameOf(path),
      onCommit: (text) => {
        const name = text.trim();
        if (name !== nameOf(path) && !isValidName(name)) {
          showNote(`"${name}" is not a valid node name`, true);
          return;
        }
        const commands = panelEditCommands(store.getGraph(), types, path, { kind: "rename", name });
        if (commands !== null) dispatch(commands);
      },
      onClose: () => {
        itemEditor = null;
        element.focus({ preventScroll: true });
      },
    });
  }

  /** The Tab menu's pick: one transaction; the new node lands under the cursor, selected. */
  function createFromMenu(nodeType: NodeTypeRef, at: Point): void {
    if (drag !== null) return;
    const now = state();
    const result = tabCreate({
      graph: store.getGraph(),
      types,
      nodeType,
      network: now.navigation.network,
      at,
      selection: now.selection,
      layout: now.layout,
    });
    dispatchCreate(result, "lovely-nodes: Tab menu create refused");
  }

  /**
   * Dispatches a create (Tab menu, Alt+click dot) with its positions as one
   * entry and selects what it made. The positions go to the editor store
   * before the dispatch, so the new nodes are never auto-laid out.
   */
  function dispatchCreate(result: TabCreateResult, refused: string): void {
    const previousLayout = state().layout;
    setLayout(result.layout);
    const outcome = history.dispatch(result.transaction, layoutChange(previousLayout, result.layout, result.created));
    if (!outcome.ok) {
      setLayout(previousLayout);
      console.warn(refused, outcome.error);
      return;
    }
    setGesture({ selection: result.selection, drag: null });
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") releaseSpace();
    if (hold === null || !releasesHold(keyPress(event), keymap, hold)) return;
    // Letting go of the knife or wire-stroke key before the button cancels the stroke.
    if (isStrokeDrag(drag)) cancelPointerGesture();
    hold = null;
  }

  /** Keys held when the window loses focus never come up here: let go of them. */
  function releaseKeys(): void {
    releaseSpace();
    if (isStrokeDrag(drag)) cancelPointerGesture();
    hold = null;
  }

  function releaseSpace(): void {
    spaceHeld = false;
    element.classList.remove("ln-pan-ready");
  }

  /**
   * Double-click on a subnet's body makes it the current network. Detected from
   * presses, not `dblclick`: every press redraws the nodes, so the browser never
   * sees two clicks on one element.
   */
  function isDoubleClickOnSubnet(event: PointerEvent): boolean {
    const graph = store.getGraph();
    const subnet = event.shiftKey || event.metaKey || event.ctrlKey ? null : subnetUnder(graph, current, networkPoint(event));
    const previous = lastPress;
    lastPress = subnet === null ? null : { path: subnet, time: event.timeStamp };
    if (subnet === null || previous === null || previous.path !== subnet || event.timeStamp - previous.time > DOUBLE_CLICK_MS) {
      return false;
    }
    lastPress = null;
    navigate(enterSubnet(graph, subnet));
    return true;
  }

  function onAuxClick(event: MouseEvent): void {
    // Stops the middle button from pasting or opening links on some platforms.
    if (event.button === 1) event.preventDefault();
  }

  const onEnter = (): void => {
    hovered = true;
  };
  const onLeave = (): void => {
    hovered = false;
  };

  svg.addEventListener("pointerdown", onPointerDown);
  svg.addEventListener("pointermove", onPointerMove);
  svg.addEventListener("pointerup", onPointerUp);
  svg.addEventListener("pointercancel", onPointerCancel);
  svg.addEventListener("wheel", onWheel, { passive: false });
  svg.addEventListener("auxclick", onAuxClick);
  svg.addEventListener("contextmenu", onContextMenu);
  element.addEventListener("pointerenter", onEnter);
  element.addEventListener("pointerleave", onLeave);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", releaseKeys);

  if (!hasCurrentView(state())) frameAll();

  return {
    goToNetwork,
    getScene: () => current,
    frameAll,
    collapseSelection: collapseCurrentSelection,
    extractSubnet,
    destroy() {
      tabMenu?.close();
      contextMenu?.close();
      itemEditor?.close();
      if (noteTimer !== null) clearTimeout(noteTimer);
      note.remove();
      unsubscribe();
      unsubscribeHistory();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseKeys);
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("pointerleave", onLeave);
      svg.remove();
      pathBar.element.remove();
      element.classList.remove("ln-network", "ln-panning", "ln-pan-ready");
    },
  };
}

function keyPress(event: KeyboardEvent): KeyPress {
  return {
    key: event.key,
    code: event.code,
    meta: event.metaKey,
    ctrl: event.ctrlKey,
    shift: event.shiftKey,
    alt: event.altKey,
    repeat: event.repeat,
  };
}

function isTyping(target: EventTarget | null): boolean {
  if (target === null || !("tagName" in target)) return false;
  const tag = String(target.tagName).toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return "isContentEditable" in target && target.isContentEditable === true;
}

/** A knife or wire stroke: letting go of its hold key before the button cancels it. */
function isStrokeDrag(drag: Drag | null): boolean {
  return drag?.kind === "knife" || drag?.kind === "wireStroke";
}

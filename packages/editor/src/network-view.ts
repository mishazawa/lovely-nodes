import {
  ROOT,
  isValidName,
  nameOf,
  validate,
  type Command,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type Path,
  type Problem,
  type Store,
} from "@lovely-nodes/core";
import { autoLayout } from "./auto-layout.js";
import { boxRect } from "./box-select.js";
import { cancelDrag } from "./cancel-drag.js";
import { createClipboardIO } from "./clipboard-io.js";
import { setItemText } from "./box-note-edits.js";
import { boxNoteKeyAction } from "./box-note-gestures.js";
import { BOX_TITLE_HEIGHT, EMPTY_BOXES_AND_NOTES, itemsIn, sameItem, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import { followBoxesAndNotesEvents } from "./boxes-notes-follow.js";
import { collapseSelection, type SubnetEdit } from "./collapse-selection.js";
import { contextMenuItems, contextMenuPress, type ContextMenuItem } from "./context-menu.js";
import { openContextMenu, type ContextMenu } from "./context-menu-dom.js";
import { describePlanError } from "./describe-plan-error.js";
import { dotOnWire } from "./dot-on-wire.js";
import { drawScene } from "./draw-svg.js";
import { duplicateDrag } from "./duplicate-drag.js";
import { duplicateSelection } from "./duplicate-selection.js";
import type { EditorHistory } from "./editor-history.js";
import { copyFragment, fragmentText, parseFragment } from "./fragment.js";
import { FLAG_WIDTH, NODE_HEIGHT, type Point } from "./geometry.js";
import { IDLE, type Drag, type GestureContext, type GestureResult, type GestureState } from "./gesture.js";
import { extractContents } from "./extract-contents.js";
import { boxesChange, deletedPositions, layoutChange, restorePositions } from "./history.js";
import { hitTest } from "./hit-test.js";
import { openItemTextEditor, type ItemTextEditor } from "./item-text-editor.js";
import { historyNote } from "./history-note.js";
import { keyAction } from "./key-gestures.js";
import { isHoldAction, matchKey, platformOf, releasesHold, resolveKeymap, type KeyPress, type Keymap, type KeymapAction } from "./keymap.js";
import { followLayoutEvents, type Layout } from "./layout.js";
import {
  enterSubnet,
  followNavigation,
  goUp,
  jumpTo,
  nearestNetwork,
  rememberView,
  subnetUnder,
  switchView,
  typesOfferedIn,
  type Navigation,
  type NetworkMove,
  type ViewMemory,
} from "./navigation.js";
import { createPathBar } from "./path-bar.js";
import { panelEditCommands } from "./parm-edit.js";
import { cornerUnderCursor, pasteFragment, type PasteResult } from "./paste-fragment.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { graphWhileDragging } from "./shake-loose.js";
import { DEFAULT_SHAKE, type ShakeOptions } from "./shake.js";
import { scene, type Scene, type Selection } from "./scene.js";
import { followSelection } from "./selection.js";
import { installNetworkViewStyles } from "./styles.js";
import { tabCreate, type TabCreateResult } from "./tab-create.js";
import { tabFilterOutputType, tabFilterThrough } from "./tab-filter.js";
import { openTabMenu, type TabMenu } from "./tab-menu.js";
import { frameView, initialView, panView, toNetwork, toScreen, zoomView, type View } from "./view.js";

export type NetworkViewOptions = {
  /** The element the view fills; it gets the `ln-network` class and an `<svg>` child. */
  readonly element: HTMLElement;
  readonly store: Store;
  /** The editor's one undo history; every graph change and node move of the view goes through it. */
  readonly history: EditorHistory;
  readonly types: NodeTypeRegistry;
  /** Positions to start from (e.g. restored from storage); missing ones are auto-laid out. */
  readonly layout?: Layout;
  /**
   * The network to start in and the views remembered per network (e.g. restored
   * from storage). Without a remembered view the starting network is framed on
   * mount; without `navigation` the view starts at the root, framed.
   */
  readonly navigation?: Navigation;
  /** Network boxes and sticky notes to start from (ADR 0015). */
  readonly boxes?: BoxesAndNotes;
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
  readonly getLayout: () => Layout;
  /** Network boxes and sticky notes of every network, keyed by network path. */
  readonly getBoxes: () => BoxesAndNotes;
  /** The current network's view. */
  readonly getView: () => View;
  /** The current network and the view of every network seen, the current one included: what to persist. */
  readonly getNavigation: () => Navigation;
  /** Makes `network` (the root or a subnet) current, as the path bar does; selects as `jumpTo` says. */
  readonly goToNetwork: (network: Path) => void;
  readonly getScene: () => Scene;
  readonly getSelection: () => Selection;
  /** Called after the selection changes, e.g. to show the selected node's parms. Returns an unsubscribe. */
  readonly onSelectionChange: (listener: (selection: Selection) => void) => () => void;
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
 * The stateful edge of the network view: holds layout, view and gesture state,
 * follows the store's events, draws the scene, handles pan and zoom, and feeds
 * pointer and key events to the pure gesture functions. Each gesture that
 * changes the graph is dispatched through the editor history as one entry,
 * and so is each node move. Talks to core only through the store.
 */
export function mountNetworkView(options: NetworkViewOptions): NetworkView {
  const { element, store, history, types } = options;
  const document = element.ownerDocument;
  const window = document.defaultView;
  if (window === null) throw new Error("mountNetworkView: element is not in a window");
  const keymap = resolveKeymap(options.keymap, platformOf(window.navigator.platform || window.navigator.userAgent));
  const shake: ShakeOptions = { ...DEFAULT_SHAKE, ...options.shake };
  installNetworkViewStyles(document);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const pathBar = createPathBar(document, (network) => goToNetwork(network), () => navigate(goUp(store.getGraph(), view.network)));
  element.classList.add("ln-network");
  element.tabIndex = 0;
  /** A short transient message over the view's bottom-left corner. */
  const note = document.createElement("div");
  note.className = "ln-toast";
  note.hidden = true;
  note.setAttribute("role", "status");
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  element.append(pathBar.element, svg, note);

  const startNetwork = nearestNetwork(store.getGraph(), options.navigation?.network ?? ROOT);
  /** Views of the networks seen so far; the current network's may be stale until `rememberView`. */
  let views: ViewMemory = options.navigation?.views ?? {};
  const startTransform = views[startNetwork];
  let view: View = startTransform === undefined ? initialView(startNetwork) : { network: startNetwork, ...startTransform };
  let layout: Layout = options.layout ?? {};
  let boxes: BoxesAndNotes = options.boxes ?? EMPTY_BOXES_AND_NOTES;
  /** Boxes and notes when the current pointer gesture began; what its history entry goes back to. */
  let boxesAtPress: BoxesAndNotes = boxes;
  let itemEditor: ItemTextEditor | null = null;
  /** The last primary press on an editable part of a box or note, to tell a double-click. */
  let lastItemPress: { item: NetworkItemRef; time: number } | null = null;
  let gesture: GestureState = IDLE;
  let gesturePointer: number | null = null;
  const selectionListeners = new Set<(selection: Selection) => void>();
  let problems: readonly Problem[] = validate(store.getGraph(), types);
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
  let selectionBeforeDuplicate: Selection = gesture.selection;
  // navigator.clipboard is missing outside secure contexts, whatever the DOM types say.
  const systemClipboard: Clipboard | undefined = window.navigator.clipboard ?? undefined;
  const clipboard = createClipboardIO(systemClipboard);

  /** Places any node that has no position yet, then computes the scene. */
  function buildScene(): Scene {
    // A drag shaken loose shows its wires gone (and the chain healed) until release.
    const graph = graphWhileDragging(gesture, store.getGraph());
    layout = autoLayout(graph, layout, view.network);
    const drag = gesture.drag;
    const wireDraft = drag?.kind === "wire" ? drag.draft : null;
    const box = drag?.kind === "box" ? boxRect(drag.origin, drag.pointer) : null;
    const knife = drag?.kind === "knife" ? { stroke: drag.stroke, cut: drag.cut } : null;
    const wireStroke = drag?.kind === "wireStroke" ? { stroke: drag.stroke, visited: drag.visited, wires: drag.wires } : null;
    return scene({
      graph,
      types,
      layout,
      view,
      selection: gesture.selection,
      problems,
      wireDraft,
      box,
      boxes,
      selectedItem: gesture.item ?? null,
      insertTarget: drag?.kind === "nodes" ? drag.insert : null,
      knife,
      wireStroke,
    });
  }

  function drawCurrent(): void {
    drawScene(svg, current);
    pathBar.show(view.network);
  }

  function render(): void {
    current = buildScene();
    drawCurrent();
  }

  function frameAll(): void {
    // Bounds of this network's nodes, placing any that have no position yet.
    current = buildScene();
    const rect = svg.getBoundingClientRect();
    view = frameView(view, current.bounds, { width: rect.width, height: rect.height });
    render();
  }

  /**
   * Makes `move.network` current: remembers this network's view, brings back the
   * target's (framing it on a first visit) and selects what the move says.
   */
  function navigate(move: NetworkMove | null): void {
    if (move === null || gesture.drag !== null) return;
    tabMenu?.close();
    contextMenu?.close();
    const switched = switchView(view, views, move.network);
    views = switched.views;
    view = switched.view ?? initialView(move.network);
    setGesture({ selection: move.selection, drag: null });
    if (switched.view === null) frameAll();
    else render();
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
    if (gesture.drag !== null) return;
    if (!edit.ok) {
      showNote(describePlanError(edit.error), true);
      return;
    }
    const previous = layout;
    layout = restorePositions(layout, edit.layout.after);
    const before = boxes;
    // Reparenting drops box memberships, extract drops the subnet's own boxes and notes: undo puts them back.
    const result = history.dispatch(edit.commands, edit.layout, () => boxesChange(before, boxes));
    if (!result.ok) {
      layout = previous;
      console.warn("lovely-nodes: subnet edit refused", result.error);
      showNote("That change was refused", true);
      render();
      return;
    }
    layout = restorePositions(layout, edit.layout.after);
    setGesture({ selection: edit.selection, drag: null });
    render();
  }

  function collapseCurrentSelection(): void {
    applySubnetEdit(collapseSelection({ graph: store.getGraph(), types, selection: gesture.selection, layout }));
  }

  function extractSubnet(path: Path): void {
    applySubnetEdit(extractContents({ graph: store.getGraph(), types, path, layout }));
  }

  function goToNetwork(network: Path): void {
    navigate(jumpTo(store.getGraph(), view.network, network));
  }

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = svg.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function networkPoint(event: { clientX: number; clientY: number }): Point {
    return toNetwork(view, localPoint(event));
  }

  /** Sets the gesture state; a state built without `hold` keeps the hold key that is down. */
  function setGesture(next: GestureState): void {
    const previous = gesture.selection;
    gesture = next.hold === undefined ? { ...next, hold: gesture.hold ?? null } : next;
    if (next.selection !== previous) for (const listener of selectionListeners) listener(next.selection);
  }

  /** Applies a gesture step: new state and layout, then its transaction (if any), then a redraw. */
  function applyGesture(result: GestureResult): void {
    setGesture(result.state);
    layout = result.layout;
    if (result.boxes !== undefined) boxes = result.boxes;
    if (result.transaction !== null) dispatch(result.transaction);
    render();
  }

  /**
   * Dispatches through the history; a delete also records the deleted nodes'
   * positions, and the boxes and notes as they were before the events were
   * followed (memberships a delete or reparent dropped), so undo restores both.
   */
  function dispatch(commands: readonly Command[]): void {
    const before = boxes;
    const result = history.dispatch(commands, deletedPositions(layout, commands), () => boxesChange(before, boxes));
    if (!result.ok) console.warn("lovely-nodes: gesture refused", result.error);
  }

  function gestureContext(): GestureContext {
    return { graph: store.getGraph(), scene: current, layout, boxes, types, shake };
  }

  const unsubscribe = store.subscribe((batch) => {
    layout = followLayoutEvents(layout, batch.events);
    boxes = followBoxesAndNotesEvents(boxes, batch.events);
    problems = validate(batch.graph, types);
    // Renames carry the selection along; nodes that are gone (with the network they were in) drop out of it.
    setGesture({ ...gesture, selection: followSelection(gesture.selection, batch.events, batch.graph, types) });
    const followed = followNavigation({ network: view.network, views: rememberView(views, view) }, batch.events, batch.graph);
    views = followed.views;
    if (followed.network !== view.network) {
      // The current subnet was renamed, or is gone and the view went up: show the new network's view.
      const transform = views[followed.network];
      view = transform === undefined ? initialView(followed.network) : { network: followed.network, ...transform };
      if (transform === undefined) {
        frameAll();
        return;
      }
    }
    render();
  });

  const unsubscribeHistory = history.subscribe((change) => {
    if (change.kind !== "undo" && change.kind !== "redo" && change.kind !== "discard") return;
    layout = restorePositions(layout, change.positions);
    if (change.boxes !== undefined) boxes = change.boxes;
    render();
    // The store's batch has already moved the view up if the current network is gone.
    const text = historyNote(change, view.network);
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
    const stroke = primary && !spaceHeld && (gesture.hold === "knife" || gesture.hold === "wireStroke");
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
    boxesAtPress = boxes;
    if (event.altKey && primary && !stroke) {
      const duplicate = duplicateDrag(gesture, gestureContext(), types, view.network, networkPoint(event));
      if (duplicate !== null) {
        selectionBeforeDuplicate = gesture.selection;
        history.open("duplicate");
        duplicating = true;
        applyGesture(duplicate);
        return;
      }
      // Alt+click on a wire inserts a dot there.
      const dot = dotOnWire(gestureContext(), types, view.network, networkPoint(event));
      if (dot !== null) {
        svg.releasePointerCapture(event.pointerId);
        gesturePointer = null;
        dispatchCreate(dot, "lovely-nodes: dot insert refused");
        return;
      }
    }
    applyGesture(pointerDown(gesture, gestureContext(), networkPoint(event), modifiers));
    // A box or note toggled or recoloured by the press: one entry, right away.
    if (gesture.drag === null) history.record(null, boxesChange(boxesAtPress, boxes));
  }

  function onPointerMove(event: PointerEvent): void {
    lastPointer = localPoint(event);
    if (gesturePointer === event.pointerId && gesture.drag !== null) {
      applyGesture(pointerMove(gesture, gestureContext(), networkPoint(event), pointerModifiers(event), event.timeStamp));
      return;
    }
    if (pan === null || event.pointerId !== pan.pointerId) return;
    const point = localPoint(event);
    view = panView(view, point.x - pan.last.x, point.y - pan.last.y);
    pan = { pointerId: pan.pointerId, last: point };
    render();
  }

  function onPointerUp(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      const drag = gesture.drag;
      const result = pointerUp(gesture, gestureContext(), networkPoint(event), pointerModifiers(event));
      if (drag?.kind === "nodes" && result.transaction !== null) {
        dropOntoWire(drag.start, drag.paths, result);
        endDuplicate();
        return;
      }
      applyGesture(result);
      // The whole set moved together (joining or leaving boxes): one history entry.
      if (drag?.kind === "nodes") history.record(layoutChange(drag.start, layout, drag.paths), boxesChange(boxesAtPress, boxes));
      // A box with its nodes and notes, or a note, moved or resized: one entry.
      if (drag?.kind === "item") {
        history.record(layoutChange(drag.start, layout, Object.keys(drag.start)), boxesChange(drag.startBoxes, boxes));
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
    setGesture(result.state);
    layout = result.layout;
    if (result.boxes !== undefined) boxes = result.boxes;
    const before = boxesAtPress;
    const move = layoutChange(start, layout, paths);
    const outcome = history.dispatch(result.transaction ?? [], move, () => boxesChange(before, boxes));
    if (!outcome.ok) {
      console.warn("lovely-nodes: shake or drop onto a wire refused", outcome.error);
      history.record(move, boxesChange(before, boxes));
    }
    render();
  }

  /** A cancelled gesture is dropped without a transaction. */
  function onPointerCancel(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      applyGesture(cancelDrag(gesture, gestureContext()));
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
    applyGesture(cancelDrag(gesture, gestureContext()));
    if (!duplicating) return;
    duplicating = false;
    history.close();
    history.undo();
    setGesture({ selection: selectionBeforeDuplicate, drag: null });
    render();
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
    view = zoomView(view, localPoint(event), Math.exp(-pixels * WHEEL_ZOOM_RATE));
    render();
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
      setGesture({ ...gesture, hold: action });
      return;
    }
    if (action === "frame") {
      frameAll();
      return;
    }
    // Undo or a delete in the middle of a drag would pull the graph from under it.
    if (gesture.drag !== null) return;
    if (boxNoteKey(action)) return;
    const result = keyAction(action, gesture.selection, store.getGraph(), view.network);
    if (result === null) return;
    if (result.kind === "undo") history.undo();
    else if (result.kind === "redo") history.redo();
    else if (result.kind === "tab-menu") openMenu();
    else if (result.kind === "enter") navigate(enterSubnet(store.getGraph(), result.path));
    else if (result.kind === "up") navigate(goUp(store.getGraph(), view.network));
    else if (result.kind === "copy") copySelection();
    else if (result.kind === "cut") {
      copySelection();
      dispatch(result.commands);
    } else if (result.kind === "paste") void paste();
    else if (result.kind === "collapse") collapseCurrentSelection();
    else if (result.kind === "select") {
      setGesture({ selection: result.selection, drag: null });
      render();
    } else dispatch(result.commands);
  }

  function copySelection(): void {
    const fragment = copyFragment(store.getGraph(), layout, view.network, gesture.selection.nodes);
    if (fragment !== null) clipboard.write(fragmentText(fragment));
  }

  /** The pointer in network space, or the middle of the view when the pointer is elsewhere. */
  function cursorPoint(): Point {
    const rect = svg.getBoundingClientRect();
    const at = hovered && lastPointer !== null ? lastPointer : { x: rect.width / 2, y: rect.height / 2 };
    return toNetwork(view, at);
  }

  /** Pastes the clipboard under the cursor as one entry and selects it; text that is not a fragment is ignored. */
  async function paste(): Promise<void> {
    const text = await clipboard.read();
    const fragment = parseFragment(text, types);
    if (fragment === null || gesture.drag !== null) return;
    const result = pasteFragment({
      graph: store.getGraph(),
      types,
      fragment,
      network: view.network,
      layout,
      corner: cornerUnderCursor(fragment, cursorPoint()),
    });
    if (result !== null) dispatchPaste(result, "paste");
  }

  /** Dispatches a planned paste or duplicate as one entry with the pasted nodes' positions, and selects them. */
  function dispatchPaste(result: PasteResult, what: string): void {
    const previousLayout = layout;
    layout = result.layout;
    const placed = Object.keys(result.layout).filter((path) => result.layout[path] !== previousLayout[path]);
    const outcome = history.dispatch(result.transaction, layoutChange(previousLayout, result.layout, placed));
    if (!outcome.ok) {
      layout = previousLayout;
      console.warn(`lovely-nodes: ${what} refused`, outcome.error);
      return;
    }
    setGesture({ selection: result.selection, drag: null });
    render();
  }

  /** The context menu's Duplicate: the selection copied beside itself, one entry. */
  function duplicateCurrentSelection(): void {
    if (gesture.drag !== null) return;
    const result = duplicateSelection({
      graph: store.getGraph(),
      types,
      network: view.network,
      layout,
      paths: gesture.selection.nodes,
    });
    if (result !== null) dispatchPaste(result, "duplicate");
  }

  /** Network box, sticky note, and delete on a selected box or note: one history entry each. Returns true when handled. */
  function boxNoteKey(action: KeymapAction): boolean {
    const result = boxNoteKeyAction(action, {
      selection: gesture.selection,
      item: gesture.item ?? null,
      boxes,
      layout,
      network: view.network,
      at: cursorPoint(),
    });
    if (result === null) return false;
    history.record(null, boxesChange(boxes, result.boxes));
    boxes = result.boxes;
    gesture = { ...gesture, item: result.item };
    render();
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
    const network = view.network;
    const items = itemsIn(boxes, network);
    const box = item.type === "box" ? items.boxes[item.id] : undefined;
    const note = item.type === "note" ? items.notes[item.id] : undefined;
    const area = box !== undefined ? { ...box.rect, height: BOX_TITLE_HEIGHT } : note?.rect;
    if (area === undefined) return;
    const corner = toScreen(view, { x: area.x, y: area.y });
    itemEditor = openItemTextEditor({
      container: element,
      rect: { x: corner.x, y: corner.y, width: area.width * view.scale, height: Math.max(BOX_TITLE_HEIGHT, area.height * view.scale) },
      multiline: item.type === "note",
      value: box?.title ?? note?.text ?? "",
      onCommit: (text) => {
        const next = setItemText(boxes, network, item, text);
        history.record(null, boxesChange(boxes, next));
        boxes = next;
        render();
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
    tabMenu = openTabMenu({
      container: element,
      at: inElement(at),
      types: typesOfferedIn(types, graph, view.network),
      outputType: tabFilterOutputType({ graph, types, selection: gesture.selection, network: view.network }),
      through: tabFilterThrough({ graph, types, selection: gesture.selection, network: view.network }),
      onPick: (nodeType) => createFromMenu(nodeType, toNetwork(view, at)),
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
    if (gesturePointer !== null || pan !== null || gesture.drag !== null) return;
    element.focus({ preventScroll: true });
    tabMenu?.close();
    contextMenu?.close();
    const point = localPoint(event);
    const press = contextMenuPress(current, gesture.selection, toNetwork(view, point));
    if (press.kind === "tab-menu") {
      // A selected wire is dropped first, so the menu creates at the click rather than inserting into the wire.
      if (press.selection !== gesture.selection) {
        setGesture({ selection: press.selection, drag: null });
        render();
      }
      openMenu(point);
      return;
    }
    if (press.kind === "none") return;
    setGesture({ selection: press.selection, drag: null });
    render();
    const items = contextMenuItems({
      graph: store.getGraph(),
      types,
      layout,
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
    if (gesture.drag !== null) return;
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
    if (gesture.drag !== null) return;
    const result = tabCreate({
      graph: store.getGraph(),
      types,
      nodeType,
      network: view.network,
      at,
      selection: gesture.selection,
      layout,
    });
    dispatchCreate(result, "lovely-nodes: Tab menu create refused");
  }

  /** Dispatches a create (Tab menu, Alt+click dot) with its positions as one entry and selects what it made. */
  function dispatchCreate(result: TabCreateResult, refused: string): void {
    const previousLayout = layout;
    layout = result.layout;
    const outcome = history.dispatch(result.transaction, layoutChange(previousLayout, result.layout, result.created));
    if (!outcome.ok) {
      layout = previousLayout;
      console.warn(refused, outcome.error);
      return;
    }
    setGesture({ selection: result.selection, drag: null });
    render();
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") releaseSpace();
    const held = gesture.hold ?? null;
    if (held === null || !releasesHold(keyPress(event), keymap, held)) return;
    // Letting go of the knife or wire-stroke key before the button cancels the stroke.
    if (isStrokeDrag(gesture.drag)) cancelPointerGesture();
    setGesture({ ...gesture, hold: null });
  }

  /** Keys held when the window loses focus never come up here: let go of them. */
  function releaseKeys(): void {
    releaseSpace();
    if (isStrokeDrag(gesture.drag)) cancelPointerGesture();
    if ((gesture.hold ?? null) !== null) setGesture({ ...gesture, hold: null });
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

  if (startTransform === undefined) frameAll();

  return {
    getLayout: () => layout,
    getBoxes: () => boxes,
    getView: () => view,
    getNavigation: () => ({ network: view.network, views: rememberView(views, view) }),
    goToNetwork,
    getScene: () => current,
    getSelection: () => gesture.selection,
    onSelectionChange(listener) {
      selectionListeners.add(listener);
      return () => {
        selectionListeners.delete(listener);
      };
    },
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
      selectionListeners.clear();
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

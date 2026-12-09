import { nameOf, type NodeShape, type OutputRef, type Path } from "@lovely-nodes/core";
import { createClipboardIO } from "./clipboard-io.js";
import { BOX_TITLE_HEIGHT, itemsIn, type NetworkItemRef } from "./boxes-notes.js";
import { contextMenuItems, type ContextMenuItem } from "./context-menu.js";
import { openContextMenu } from "./context-menu-dom.js";
import { createSceneDrawer } from "./draw-canvas.js";
import { readPalette } from "./draw-palette.js";
import type { EditorState, Overlay } from "./editor-state.js";
import type { EditorNotification, EditorStore } from "./editor-store.js";
import { copyFragment, fragmentText, parseFragment } from "./fragment.js";
import { NODE_HEIGHT, type Point } from "./geometry.js";
import { openItemTextEditor } from "./item-text-editor.js";
import { nodeNameInput } from "./node-name-input.js";
import { NODE_COLOURS, sharedColour, sharedShape } from "./node-appearance.js";
import { NODE_SHAPES, SHAPE_LABELS, isNodeShape, outlineSvgPath, shapeOutline } from "./node-shape.js";
import { openSwatchPalette, type PaletteSwatch } from "./swatch-palette.js";
import { readyIcon, type NodeIcon } from "./node-icon.js";
import type { Drag } from "./gesture.js";
import { pointerDragOf } from "./gesture-phases.js";
import type { Intent, PointerMode, PointerModifiers } from "./intents.js";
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
import { typesOfferedIn } from "./navigation.js";
import { currentView, hasCurrentView } from "./navigation-steps.js";
import { NODE_DROP_EVENT, NODE_DROP_SELECTOR } from "./node-drop.js";
import { droppedNodePath } from "./node-picker.js";
import { createPathBar } from "./path-bar.js";
import type { Scene } from "./scene.js";
import { installNetworkViewStyles } from "./styles.js";
import { tabFilterOutputType, tabFilterThrough } from "./tab-filter.js";
import { openTabMenu } from "./tab-menu.js";
import { keepsOverlayWidget } from "./overlay-widget.js";
import { hoverAt, hoverKey, tooltipAt, type Hover } from "./view-hover.js";
import { toNetwork, toScreen, type ViewportSize } from "./view.js";

export type NetworkViewOptions = {
  /** The element the view fills; it gets the `ln-network` class and a `<canvas>` child. */
  readonly element: HTMLElement;
  /**
   * The editor store the view draws and changes: positions, boxes and notes,
   * the current network and its view, the selection. The graph and the node
   * types come from it too.
   */
  readonly editorStore: EditorStore;
  /**
   * Key bindings that replace the defaults of the actions they name (see
   * `DEFAULT_KEYMAP`); `Mod` is Cmd on macOS and Ctrl elsewhere. A combo that
   * cannot be read throws here.
   */
  readonly keymap?: Keymap | undefined;
  /** Tooltips over the flag strips, saying what a click does; on unless false. */
  readonly flagTooltips?: boolean | undefined;
  /**
   * The swatches of the node colour palette (C, and Colour… in the node menu;
   * ADR 0033), CSS colours in order; `NODE_COLOURS` without it.
   */
  readonly nodeColours?: readonly string[] | undefined;
  /**
   * The host's picture for a node type's `icon` id (ADR 0032), drawn inside the
   * nodes' boxes and beside the type's label in the Tab menu; null for none. An
   * `<img>` still loading is drawn once it loads. No icons without it.
   */
  readonly nodeIcon?: NodeIcon | undefined;
};

export type NetworkView = {
  /** Frames every node of the current network, as the H key does (`view/frame` with the element's size). */
  readonly frameAll: () => void;
  /** Removes listeners and the canvas. */
  readonly destroy: () => void;
};

/** Wheel delta (pixels) to zoom factor: one notch of ~100 px zooms ~20 %. */
const WHEEL_ZOOM_RATE = 0.002;
/** Two primary presses within this many milliseconds, and this many screen pixels of each other, are a double-click. */
const DOUBLE_CLICK_MS = 400;
const DOUBLE_CLICK_PX = 8;
/** How long a transient note (an undo elsewhere, a refusal) stays up. */
const NOTE_MS = 3000;

/**
 * The stateful edge of the network view over an editor store: draws the
 * store's state and gesture after every notification of it and shows its
 * messages as a toast. Pointer input, keys, menus, pan and zoom become
 * intents (`editorStore.dispatch`): the primary button is `pointer/*` and
 * `gesture/cancel`, whose gesture the editor store runs; the middle button
 * and Space+drag are `view/pan`. What is open over the network is
 * `state.overlay`: the view opens the Tab menu, the node menu or the
 * in-place text editor it names and keeps only what their input holds (the
 * search, the highlighted row, uncommitted text) and where they sit on
 * screen. Raw input stays here: hover, the last pointer, double-click
 * memory, the held knife or wire-stroke key, Space, a pan in progress.
 */
export function mountNetworkView(options: NetworkViewOptions): NetworkView {
  const { element, editorStore } = options;
  const { types } = editorStore;
  const document = element.ownerDocument;
  const window = document.defaultView;
  if (window === null) throw new Error("mountNetworkView: element is not in a window");
  /** The window, narrowed for the closures below. */
  const host: Window = window;
  const keymap = resolveKeymap(options.keymap, platformOf(window.navigator.platform || window.navigator.userAgent));
  installNetworkViewStyles(document);

  const canvas = document.createElement("canvas");
  const pathBar = createPathBar(
    document,
    (path) => act({ type: "network/go", path }),
    () => act({ type: "network/up" }),
  );
  element.classList.add("ln-network");
  element.tabIndex = 0;
  /** A short transient message over the view's bottom-left corner. */
  const note = document.createElement("div");
  note.className = "ln-toast";
  note.hidden = true;
  note.setAttribute("role", "status");
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  element.append(pathBar.element, canvas, note);
  const drawer = createSceneDrawer(canvas);
  /** The canvas's size in CSS pixels, once known (from the `ResizeObserver`); nothing is drawn before. */
  let canvasSize: ViewportSize | null = null;
  /** The animation frame that will draw `current`, while one is requested: at most one draw per frame. */
  let frameRequest: number | null = null;
  /** What the pointer is over, for the hover highlight; raw input, kept here. */
  let hover: Hover = null;

  /** The knife or wire-stroke key held right now, if any: the `mode` of the next press. */
  let hold: HoldAction | null = null;
  /** The menu or in-place editor drawing `state.overlay`, while one is open. */
  let shown: ShownOverlay | null = null;
  /** The pointer whose press started the editor store's gesture, while it runs. */
  let gesturePointer: number | null = null;
  let current: Scene = editorStore.getScene();
  drawCurrent();

  let pan: { pointerId: number; last: Point } | null = null;
  let spaceHeld = false;
  let hovered = false;
  /** The pointer's last position over the view, in its pixels; where the Tab menu opens. */
  let lastPointer: Point | null = null;
  /** The last primary press (in the canvas's pixels), to tell a double-click. */
  let lastPress: { at: Point; time: number } | null = null;
  // navigator.clipboard is missing outside secure contexts, whatever the DOM types say.
  const systemClipboard: Clipboard | undefined = window.navigator.clipboard ?? undefined;
  const clipboard = createClipboardIO(systemClipboard);

  function state(): EditorState {
    return editorStore.getState();
  }

  function network(): Path {
    return state().navigation.network;
  }

  /** Dispatches an intent to the editor store; its notification redraws and shows its message. */
  function act(intent: Intent): void {
    editorStore.dispatch(intent);
  }

  function drawCurrent(): void {
    requestDraw();
    pathBar.show(network());
  }

  /** Draws `current` on the next animation frame; requests made before it share that one draw. */
  function requestDraw(): void {
    if (frameRequest !== null) return;
    frameRequest = host.requestAnimationFrame(() => {
      frameRequest = null;
      paint();
    });
  }

  function paint(): void {
    if (canvasSize === null) return;
    const style = host.getComputedStyle(element);
    drawer.draw(current, {
      size: canvasSize,
      pixelRatio: host.devicePixelRatio,
      palette: readPalette((variable) => style.getPropertyValue(variable)),
      hover,
      icon: (id) => readyIcon(options.nodeIcon, id, drawWhenLoaded),
    });
  }

  /** Icon images already waited for, so each gets one load listener. */
  const loadingIcons = new WeakSet<HTMLImageElement>();

  /** An icon's image is still loading: draw again once it has (ADR 0032). */
  function drawWhenLoaded(image: HTMLImageElement): void {
    if (loadingIcons.has(image)) return;
    loadingIcons.add(image);
    image.addEventListener(
      "load",
      () => {
        if (canvas.isConnected) requestDraw();
      },
      { once: true },
    );
  }

  /** Follows the pointer over the scene: redraws when the highlight changes and sets the tooltip. */
  function updateHover(at: Point | null): void {
    const next = at === null ? null : hoverAt(current, at);
    const tooltip = at === null ? null : tooltipAt(current, at, { flags: options.flagTooltips !== false });
    const title = tooltip ?? "";
    if (canvas.title !== title) canvas.title = title;
    if (hoverKey(next) === hoverKey(hover)) return;
    hover = next;
    requestDraw();
  }

  function render(): void {
    // The editor store's scene, which its next pointer step hit-tests too: built once per state.
    current = editorStore.getScene();
    drawCurrent();
  }

  function frameAll(): void {
    const rect = canvas.getBoundingClientRect();
    act({ type: "view/frame", size: { width: rect.width, height: rect.height } });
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

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function networkPoint(event: { clientX: number; clientY: number }): Point {
    return toNetwork(currentView(state()), localPoint(event));
  }

  const unsubscribe = editorStore.subscribe((notification) => {
    if (notification.events.some((event) => event.type === "graph:replaced")) dropLocalState();
    // The gesture ended without this view's release (a foreign change completed it): let go of the pointer.
    if (notification.gesture === null) letGoOfPointer();
    showMessage(notification);
    // A network shown for the first time (entered, gone up to, loaded) is framed; its notification redraws.
    if (!hasCurrentView(state())) {
      syncOverlay();
      frameAll();
      return;
    }
    render();
    syncOverlay();
  });

  /** A notification's message as a toast: a refusal (nothing changed) as a problem, an undo note plainly. */
  function showMessage(notification: EditorNotification): void {
    if (notification.message === null) return;
    showNote(notification.message, notification.events.length === 0);
  }

  /**
   * A whole graph swapped in: the editor store dropped the gesture over the
   * old one (and closed what was open over it; `syncOverlay` takes its
   * widget down); the pointer and the double-click memory go.
   */
  function dropLocalState(): void {
    letGoOfPointer();
    lastPress = null;
  }

  /** Stops treating the gesture's pointer as one: its later moves and release do nothing. */
  function letGoOfPointer(): void {
    if (gesturePointer !== null && canvas.hasPointerCapture(gesturePointer)) canvas.releasePointerCapture(gesturePointer);
    gesturePointer = null;
  }

  function onPointerDown(event: PointerEvent): void {
    const middle = event.button === 1;
    const primary = event.button === 0;
    if (!middle && !primary) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    if (pan !== null || gesturePointer !== null) return;
    // With the knife or wire-stroke key held the press starts that stroke wherever it lands:
    // no double-click, no Alt+drag duplicate, no Alt+click dot.
    const mode = primary && !spaceHeld ? modeOf(hold) : undefined;
    if (primary && !spaceHeld && mode === undefined && isDoubleClick(event)) return;
    canvas.setPointerCapture(event.pointerId);
    if (middle || spaceHeld) {
      pan = { pointerId: event.pointerId, last: localPoint(event) };
      element.classList.add("ln-panning");
      return;
    }
    gesturePointer = event.pointerId;
    const point = networkPoint(event);
    const modifiers = pointerModifiers(event);
    const pressed = editorStore.dispatch(mode === undefined ? { type: "pointer/down", point, modifiers } : { type: "pointer/down", point, modifiers, mode });
    // A click target (a flag, a box's toggle or swatch, a wire) is one-shot, and a refused press starts nothing: no gesture of this pointer runs.
    if (!pressed.ok || editorStore.getGesture() === null) letGoOfPointer();
  }

  function onPointerMove(event: PointerEvent): void {
    lastPointer = localPoint(event);
    if (pan === null) updateHover(networkPoint(event));
    if (gesturePointer === event.pointerId) {
      act({ type: "pointer/move", point: networkPoint(event), modifiers: pointerModifiers(event), time: event.timeStamp });
      return;
    }
    if (pan === null || event.pointerId !== pan.pointerId) return;
    const point = localPoint(event);
    const last = pan.last;
    pan = { pointerId: pan.pointerId, last: point };
    act({ type: "view/pan", by: { x: point.x - last.x, y: point.y - last.y } });
  }

  function onPointerUp(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      if (dropOntoNodeField(event)) return;
      act({ type: "pointer/up", point: networkPoint(event), modifiers: pointerModifiers(event) });
      return;
    }
    endPan(event);
  }

  /**
   * A node drag released outside the view over a `node` parm's field (ADR 0038,
   * `node-drop.ts`): the drag is cancelled, so the nodes go back with no history
   * entry, and the field gets `ln-node-drop` with the dropped node's path. False
   * for any other release.
   */
  function dropOntoNodeField(event: PointerEvent): boolean {
    const dropped = droppedNodePath(pointerDragOf(editorStore.getGesture()), editorStore.getState().selection.current);
    if (dropped === null) return false;
    const under = element.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    const target = under === null || element.contains(under) ? null : under.closest(NODE_DROP_SELECTOR);
    if (target === null) return false;
    act({ type: "gesture/cancel" });
    target.dispatchEvent(new CustomEvent(NODE_DROP_EVENT, { bubbles: true, detail: { path: dropped } }));
    return true;
  }

  /** The browser took the pointer away: the gesture is cancelled. */
  function onPointerCancel(event: PointerEvent): void {
    if (gesturePointer === event.pointerId) {
      gesturePointer = null;
      act({ type: "gesture/cancel" });
      return;
    }
    endPan(event);
  }

  /**
   * Esc, or a stroke's key let go of, while the gesture runs: lets go of the
   * pointer (its release does nothing) and cancels the gesture, which puts
   * back what it changed and records nothing.
   */
  function cancelGesture(): void {
    letGoOfPointer();
    act({ type: "gesture/cancel" });
  }

  function endPan(event: PointerEvent): void {
    if (pan === null || event.pointerId !== pan.pointerId) return;
    pan = null;
    element.classList.remove("ln-panning");
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    act({ type: "view/zoom", at: networkPoint(event), factor: Math.exp(-pixels * WHEEL_ZOOM_RATE) });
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
      if (editorStore.getGesture() !== null) {
        cancelGesture();
        return;
      }
      // The menus and editors catch their own Esc; this closes one that lost the focus.
      if (state().overlay !== null) act({ type: "overlay/close" });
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
    if (action === "tabMenu" && tabMenuFromDraggedWire()) return;
    // During a gesture the editor store refuses all of these but the navigation.
    switch (action) {
      case "undo":
        editorStore.undo();
        return;
      case "redo":
        editorStore.redo();
        return;
      case "selectAll":
        act({ type: "selection/all" });
        return;
      case "delete":
        act({ type: "selection/delete" });
        return;
      case "copy":
        copySelection();
        return;
      case "cut":
        // Copy at the edge, then the delete; nothing when no node is selected.
        if (copySelection()) act({ type: "selection/delete" });
        return;
      case "paste":
        void paste();
        return;
      case "tabMenu":
        if (state().overlay?.type !== "tab-menu") act({ type: "overlay/tab-menu", at: cursorPoint() });
        return;
      case "enter": {
        const current = state().selection.current;
        if (current !== null) act({ type: "network/enter", path: current });
        return;
      }
      case "up":
        act({ type: "network/up" });
        return;
      case "collapse":
        act({ type: "selection/collapse" });
        return;
      case "bypass":
      case "lock":
        act({ type: "selection/toggle-flag", flag: action });
        return;
      case "template":
        act({ type: "selection/template" });
        return;
      case "templateAdd":
        act({ type: "selection/toggle-flag", flag: "template" });
        return;
      case "display":
        act({ type: "selection/display" });
        return;
      case "networkBox":
        act({ type: "box/create", at: cursorPoint() });
        return;
      case "layout":
        act({ type: "layout/arrange" });
        return;
      case "colour":
        act({ type: "overlay/colour-palette", at: cursorPoint() });
        return;
      case "shape":
        act({ type: "overlay/shape-palette", at: cursorPoint() });
        return;
      case "stickyNote":
        act({ type: "note/create", at: cursorPoint() });
        return;
    }
  }

  /** Puts the selected nodes on the clipboard; false when none is there to copy. */
  function copySelection(): boolean {
    const now = state();
    const fragment = copyFragment(editorStore.getGraph(), now.layout, now.navigation.network, now.selection.nodes);
    if (fragment === null) return false;
    clipboard.write(fragmentText(fragment));
    return true;
  }

  /** The pointer in network space, or the middle of the view when the pointer is elsewhere. */
  /**
   * Tab while dragging a wire out of an output: the drag ends without a wire
   * and the Tab menu opens at its loose end, its pick wired from that output.
   * False, doing nothing, when no such drag runs.
   */
  function tabMenuFromDraggedWire(): boolean {
    const drag = pointerDragOf(editorStore.getGesture());
    if (drag === null || drag.kind !== "wire" || drag.draft.detach !== null) return false;
    cancelGesture();
    act({ type: "overlay/tab-menu", at: drag.draft.pointer, from: drag.draft.from });
    return true;
  }

  function cursorPoint(): Point {
    const rect = canvas.getBoundingClientRect();
    const at = hovered && lastPointer !== null ? lastPointer : { x: rect.width / 2, y: rect.height / 2 };
    return toNetwork(currentView(state()), at);
  }

  /** Pastes the clipboard under the cursor (`fragment/paste`); text that is not a fragment is ignored. */
  async function paste(): Promise<void> {
    const text = await clipboard.read();
    const fragment = parseFragment(text, types);
    if (fragment !== null) act({ type: "fragment/paste", fragment, at: cursorPoint() });
  }

  /**
   * The second press of a double-click (two primary presses close in time and
   * place, without Shift or Cmd) is `pointer/double`; when it changed nothing
   * (nothing to enter or edit under it) the press is a press. Detected from
   * presses: every press redraws, so the browser never fires `dblclick`.
   */
  function isDoubleClick(event: PointerEvent): boolean {
    const at = localPoint(event);
    const previous = lastPress;
    lastPress = { at, time: event.timeStamp };
    if (previous === null || event.shiftKey || event.metaKey || event.ctrlKey) return false;
    if (event.timeStamp - previous.time > DOUBLE_CLICK_MS) return false;
    if (Math.hypot(at.x - previous.at.x, at.y - previous.at.y) > DOUBLE_CLICK_PX) return false;
    const before = state();
    act({ type: "pointer/double", point: networkPoint(event) });
    if (state() === before) return false;
    lastPress = null;
    return true;
  }

  /** The modifiers a pointer intent carries; Cmd on macOS, Ctrl stands in for it elsewhere. */
  function pointerModifiers(event: PointerEvent): PointerModifiers {
    return { shift: event.shiftKey, alt: event.altKey, cmd: event.metaKey || event.ctrlKey };
  }

  /**
   * Makes the widget over the network match `state.overlay`: keeps the one
   * open when it draws the same overlay (with what its input holds), else
   * takes it down without keeping its edit and opens the one the state names.
   */
  function syncOverlay(): void {
    const wanted = state().overlay;
    if (shown !== null && wanted !== null && keepsOverlayWidget(shown.overlay, wanted)) {
      // A node's name editor follows a rename of its node.
      shown.overlay = wanted;
      return;
    }
    if (shown === null && wanted === null) return;
    const previous = shown;
    shown = null;
    previous?.dismiss();
    if (wanted !== null) shown = openOverlay(wanted);
  }

  /**
   * Opens the widget for `overlay`, placed from the scene and the current
   * view. When it cannot be drawn (what it names is not in the scene), the
   * overlay is closed and null returned.
   */
  function openOverlay(overlay: Overlay): ShownOverlay | null {
    const opened: ShownOverlay = { overlay, dismiss: () => {} };
    const dismiss = openWidget(opened);
    if (dismiss === null) {
      editorStore.dispatch({ type: "overlay/close" });
      return null;
    }
    opened.dismiss = dismiss;
    return opened;
  }

  function openWidget(opened: ShownOverlay): (() => void) | null {
    const overlay = opened.overlay;
    switch (overlay.type) {
      case "tab-menu":
        return openTabMenuAt(opened, overlay.at, overlay.from ?? null);
      case "node-menu":
        return openNodeMenu(opened, overlay.path, overlay.at);
      case "text-editor":
        return overlay.target.type === "node-name" ? openNameEditor(opened, overlay.target.path) : openItemEditor(opened, overlay.target);
      case "colour-palette":
        return openColours(opened, overlay.at);
      case "shape-palette":
        return openShapes(opened, overlay.at);
    }
  }

  /**
   * A widget closed itself (a pick, Esc, a click elsewhere, a kept edit): the
   * focus goes back to the view, and the overlay closes unless what the widget
   * did already closed or replaced it.
   */
  function widgetClosed(opened: ShownOverlay): void {
    element.focus({ preventScroll: true });
    if (shown !== opened) return;
    shown = null;
    editorStore.dispatch({ type: "overlay/close" });
  }

  /**
   * The Tab menu at `at` (network space). Where it sits on screen is fixed when
   * it opens; a pick creates under that spot in the view as it is then. Opened
   * from a dragged wire (`from`), it filters by that output and wires the pick from it.
   */
  function openTabMenuAt(opened: ShownOverlay, at: Point, from: OutputRef | null): () => void {
    const screen = toScreen(currentView(state()), at);
    const graph = editorStore.getGraph();
    const now = state();
    const inNetwork = now.navigation.network;
    const menu = openTabMenu({
      container: element,
      at: inElement(screen),
      types: typesOfferedIn(types, graph, inNetwork),
      outputType: tabFilterOutputType({ graph, types, selection: now.selection, network: inNetwork, from }),
      through: tabFilterThrough({ graph, types, selection: now.selection, network: inNetwork, from }),
      onPick: (nodeType) => {
        const at = toNetwork(currentView(state()), screen);
        // The dragged wire's output as it is now: a rename while the menu is open moves it.
        const overlay = state().overlay;
        const wiredFrom = overlay?.type === "tab-menu" ? overlay.from : undefined;
        act(wiredFrom === undefined ? { type: "node/add", nodeType, at } : { type: "node/add", nodeType, at, from: wiredFrom });
      },
      tools: editorStore.tools,
      nodeIcon: options.nodeIcon,
      // A node tool is pasted centred where the menu opened, wired to nothing; the paste closes the menu.
      onPickTool: (tool) => act({ type: "fragment/paste", fragment: tool.fragment, at: toNetwork(currentView(state()), screen) }),
      onClose: () => widgetClosed(opened),
    });
    return menu.close;
  }

  /** A point in the canvas's pixels in the element's: the menus are placed in the element, which has the path bar above the canvas. */
  function inElement(point: Point): Point {
    const rect = canvas.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return { x: point.x + rect.left - box.left, y: point.y + rect.top - box.top };
  }

  /**
   * Right-click: `pointer/context`, whose step opens the node context menu on
   * a node or the Tab menu at the click on empty space. The browser's own
   * menu never shows over the view. Ignored while a pan is under way.
   */
  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (pan !== null) return;
    element.focus({ preventScroll: true });
    act({ type: "pointer/context", point: networkPoint(event) });
  }

  /** The node context menu of `path` at `at` (network space), its items for the selection as it is now. */
  function openNodeMenu(opened: ShownOverlay, path: Path, at: Point): () => void {
    const now = state();
    const items = contextMenuItems({ graph: editorStore.getGraph(), types, layout: now.layout, path, selection: now.selection, keymap });
    const menu = openContextMenu({
      container: element,
      at: inElement(toScreen(currentView(now), at)),
      items,
      onPick: runMenuItem,
      isCancel: (key) => matchKey(keyPress(key), keymap) === "cancel",
      onClose: () => widgetClosed(opened),
    });
    return menu.close;
  }

  /** Runs a context menu item: the same transaction as its key; a greyed item only shows why. */
  function runMenuItem(item: ContextMenuItem): void {
    if (!item.enabled) {
      if (item.note !== null) showNote(item.note, true);
      return;
    }
    const action = item.action;
    switch (action.kind) {
      case "key":
        runKeyAction(action.action);
        return;
      case "transaction":
        act({ type: "graph/edit", commands: action.commands });
        return;
      case "rename":
        act({ type: "overlay/text-editor", target: { type: "node-name", path: action.path } });
        return;
      case "duplicate":
        act({ type: "selection/duplicate" });
        return;
      case "extract":
        act({ type: "subnet/extract", path: action.path });
        return;
    }
  }

  /** The node colour palette (ADR 0033) at `at` (network space); a pick colours the selection as it is then. */
  function openColours(opened: ShownOverlay, at: Point): () => void {
    const now = state();
    const swatches = (options.nodeColours ?? NODE_COLOURS).map(
      (colour): PaletteSwatch => ({ value: colour, title: colour, paint: (cell) => (cell.style.background = colour) }),
    );
    const palette = openSwatchPalette({
      container: element,
      at: inElement(toScreen(currentView(now), at)),
      label: "Node colour",
      defaultTitle: "The node type's colour",
      swatches,
      current: sharedColour(now.appearance, now.selection.nodes),
      onPick: (colour) => act({ type: "selection/colour", colour }),
      isCancel: (key) => matchKey(keyPress(key), keymap) === "cancel",
      onClose: () => widgetClosed(opened),
    });
    return palette.close;
  }

  /** The node shape palette (ADR 0034) at `at` (network space); a pick shapes the selection as it is then. */
  function openShapes(opened: ShownOverlay, at: Point): () => void {
    const now = state();
    const swatches = NODE_SHAPES.map((shape): PaletteSwatch => ({ value: shape, title: SHAPE_LABELS[shape], paint: (cell) => drawShapePreview(cell, shape) }));
    const palette = openSwatchPalette({
      container: element,
      at: inElement(toScreen(currentView(now), at)),
      label: "Node shape",
      defaultTitle: "The node type's shape",
      swatches,
      columns: NODE_SHAPES.length,
      className: "ln-shape-palette",
      current: sharedShape(now.appearance, now.selection.nodes),
      onPick: (shape) => act({ type: "selection/shape", shape: isNodeShape(shape) ? shape : null }),
      isCancel: (key) => matchKey(keyPress(key), keymap) === "cancel",
      onClose: () => widgetClosed(opened),
    });
    return palette.close;
  }

  /**
   * Rename…: the in-place text editor over the node's name, beside the box; keeping it renames
   * the node in one entry. It follows a rename of the node while open.
   */
  function openNameEditor(opened: ShownOverlay, path: Path): (() => void) | null {
    const node = current.nodes.find((candidate) => candidate.path === path);
    if (node === undefined) return null;
    const dot = node.shape === "dot";
    const left = dot ? node.box.x : node.box.x + node.box.width + 6;
    const view = currentView(state());
    const corner = inElement(toScreen(view, { x: left, y: node.box.y }));
    const editor = openItemTextEditor({
      container: element,
      rect: { x: corner.x, y: corner.y, width: 120, height: Math.max(NODE_HEIGHT * view.scale, 22) },
      multiline: false,
      value: nameOf(path),
      filter: nodeNameInput,
      onCommit: (text) => {
        const target = opened.overlay.type === "text-editor" ? opened.overlay.target : null;
        if (target?.type === "node-name") act({ type: "node/rename", path: target.path, name: text });
      },
      onClose: () => widgetClosed(opened),
    });
    return editor.dismiss;
  }

  /** Double-click on a box's title or a note: its title or text edited in place; keeping it is one entry. */
  function openItemEditor(opened: ShownOverlay, item: NetworkItemRef): (() => void) | null {
    const items = itemsIn(state().boxes, network());
    const box = item.type === "box" ? items.boxes[item.id] : undefined;
    const note = item.type === "note" ? items.notes[item.id] : undefined;
    const area = box !== undefined ? { ...box.rect, height: BOX_TITLE_HEIGHT } : note?.rect;
    if (area === undefined) return null;
    const view = currentView(state());
    const corner = inElement(toScreen(view, { x: area.x, y: area.y }));
    const editor = openItemTextEditor({
      container: element,
      rect: { x: corner.x, y: corner.y, width: area.width * view.scale, height: Math.max(BOX_TITLE_HEIGHT, area.height * view.scale) },
      multiline: item.type === "note",
      value: box?.title ?? note?.text ?? "",
      onCommit: (text) => act({ type: "item/set-text", id: item.id, text }),
      onClose: () => widgetClosed(opened),
    });
    return editor.dismiss;
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") releaseSpace();
    if (hold === null || !releasesHold(keyPress(event), keymap, hold)) return;
    // Letting go of the knife or wire-stroke key before the button cancels the stroke.
    if (isStrokeDrag(pointerDragOf(editorStore.getGesture()))) cancelGesture();
    hold = null;
  }

  /** Keys held when the window loses focus never come up here: let go of them. */
  function releaseKeys(): void {
    releaseSpace();
    if (isStrokeDrag(pointerDragOf(editorStore.getGesture()))) cancelGesture();
    hold = null;
  }

  function releaseSpace(): void {
    spaceHeld = false;
    element.classList.remove("ln-pan-ready");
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
    updateHover(null);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("auxclick", onAuxClick);
  canvas.addEventListener("contextmenu", onContextMenu);
  element.addEventListener("pointerenter", onEnter);
  element.addEventListener("pointerleave", onLeave);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", releaseKeys);
  // A resize shows more or less of the network: draw what came into view, at the new size.
  const resizeObserver = new window.ResizeObserver(() => {
    canvasSize = { width: canvas.clientWidth, height: canvas.clientHeight };
    requestDraw();
  });
  resizeObserver.observe(canvas);
  // Moving to a screen of another pixel ratio resizes the window: redraw sharp for it.
  window.addEventListener("resize", requestDraw);

  if (!hasCurrentView(state())) frameAll();
  // An overlay already open in the editor store (an agent's, say) shows at once.
  syncOverlay();

  return {
    frameAll,
    destroy() {
      const open = shown;
      shown = null;
      open?.dismiss();
      if (noteTimer !== null) clearTimeout(noteTimer);
      note.remove();
      unsubscribe();
      // What was open over this view closes with it.
      if (state().overlay !== null) editorStore.dispatch({ type: "overlay/close" });
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseKeys);
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("pointerleave", onLeave);
      resizeObserver.disconnect();
      window.removeEventListener("resize", requestDraw);
      if (frameRequest !== null) window.cancelAnimationFrame(frameRequest);
      frameRequest = null;
      canvas.remove();
      pathBar.element.remove();
      element.classList.remove("ln-network", "ln-panning", "ln-pan-ready");
    },
  };
}

/**
 * The menu or in-place editor drawing an overlay of the state: the overlay it
 * draws (re-pointed when a rename moves its node) and how to take it down
 * without keeping its edit.
 */
type ShownOverlay = { overlay: Overlay; dismiss: () => void };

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

/** The `mode` of a press with `hold` down. */
function modeOf(hold: HoldAction | null): PointerMode | undefined {
  if (hold === "knife") return "knife";
  if (hold === "wireStroke") return "wire-stroke";
  return undefined;
}

/** Draws `shape` in a palette cell: its outline at the size of a small node. */
function drawShapePreview(cell: HTMLElement, shape: NodeShape): void {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = cell.ownerDocument.createElementNS(namespace, "svg");
  svg.setAttribute("width", "42");
  svg.setAttribute("height", "18");
  svg.setAttribute("viewBox", "0 0 42 18");
  const path = cell.ownerDocument.createElementNS(namespace, "path");
  path.setAttribute("d", outlineSvgPath(shapeOutline(shape, { x: 0.5, y: 0.5, width: 41, height: 17 })));
  svg.append(path);
  cell.append(svg);
}

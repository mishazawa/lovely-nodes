// The DOM edge of the viewport: a canvas in a container, pointer and wheel input that
// moves the camera or picks elements, a redraw on the next animation frame whenever
// something changed. It draws the geometry it is given and knows nothing about the
// graph: what a selection is used for (Delete makes a Blast) is the app's, through
// `onSelectionCommand`.
// Keys over the viewport: F frames the selection, else everything; H goes home; W cycles
// shading; O switches perspective and orthographic; Space+2/3/4 look from the top, front,
// right in orthographic, Space+1 goes back (the gizmo in
// the top right corner does the same with a click); S enters select mode, 2 picks points, 3 edges, 4
// primitives, Esc goes back to view mode; Delete/Backspace and G send the selection
// (edges: only G, ADR 0015). Enter asks the app for a selector (ADR 0016): while one
// is on, the picks are for a node's group, Enter accepts them and Esc cancels.
// A toolbar along the right edge holds the display options (ADR 0018), kept in
// localStorage.
import { emptyGeometry, geometryEdges, type Geometry } from "../geometry/index.js";
import { geometryBounds, selectionBounds } from "./bounds.js";
import { axisView, DEFAULT_CAMERA, dolly, frameBounds, homeCamera, tumble, withProjection, type Camera, type ViewAxis } from "./camera.js";
import { GIZMO_RADIUS, gizmoHit, gizmoLayout, type GizmoEnd } from "./gizmo.js";
import { highlightBuffers, meshBuffers, NO_HIGHLIGHT, type MeshBuffers } from "./meshBuffers.js";
import {
  applyPick,
  cameraRay,
  edgesInRect,
  numberLabels,
  pickEdge,
  pickModeFor,
  pickPoint,
  pickPrimitive,
  pointsInRect,
  primitivesInRect,
  projectPoints,
  screenView,
  type ComponentType,
  type PixelRect,
} from "./picking.js";
import { applyGesture, gestureFor, selectModeGestureFor, type CameraGesture, type PressGesture } from "./pointerGesture.js";
import { visibleLabels } from "./hiddenLabels.js";
import { createRenderer } from "./renderer.js";
import { loadDisplayOptions, nextShading, saveDisplayOptions, type DisplayOptions, type OptionStorage } from "./displayOptions.js";
import { ICONS, mountToolbar, setTip } from "./toolbar.js";

/**
 * The picked elements: their class and numbers, ascending. Edges are numbered as in
 * `geometryEdges`; a command's selection also carries their point pairs, flattened.
 */
export type ComponentSelection = { readonly type: ComponentType; readonly elements: readonly number[]; readonly pairs?: readonly number[] };

/** What the user asked to do with the selection: delete it, or make a group of it. */
export type SelectionCommand = "delete" | "group";

export type ViewportOptions = {
  /** Called for G over the viewport, and Delete/Backspace with a non-empty selection, when no selector is on. */
  readonly onSelectionCommand?: (command: SelectionCommand, selection: ComponentSelection) => void;
  /** Called for Enter over the viewport when no selector is on: the app may start one. */
  readonly onEnter?: () => void;
  /** Called when a selector ends by Enter (accepted, with the picks) or Esc (not accepted). */
  readonly onSelectorEnd?: (accepted: boolean, selection: ComponentSelection) => void;
  /** Where display options are kept; `localStorage` when omitted (none if it is unavailable). */
  readonly storage?: OptionStorage;
};

/** localStorage, or undefined where reading it throws (some privacy modes). */
function defaultStorage(): OptionStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** A selector (ADR 0016): what the HUD says, the classes that may be picked, and the picks to start from. */
export type SelectorStart = {
  readonly prompt: string;
  readonly types: readonly ComponentType[];
  readonly selection: ComponentSelection;
};

/** Pixels a press may move and still count as a click, not a box. */
const CLICK_SLOP = 4;
/** How near a point must be to the pointer to be picked, in pixels. */
const POINT_RADIUS = 8;
/** Most element numbers drawn at once; past it the screen is unreadable anyway. */
const MAX_LABELS = 2000;
/** The gizmo's side, CSS pixels. */
const GIZMO_SIZE = 84;
const AXIS_COLORS = { x: "#ef7a72", y: "#8fd07f", z: "#6fa8ee" } as const;
/** Space + digit: the axis views, as in Houdini's Space + numpad-less keys. */
const SPACE_VIEWS: Record<string, ViewAxis> = { "2": "+y", "3": "+z", "4": "+x" };
const SHADING_NAMES = { wireframe: "wireframe", shaded: "shaded", shadedWire: "shaded + wire" } as const;
const LABEL_COLORS = { point: "#ffd180", primitive: "#80d8ff" } as const;

const EMPTY = emptyGeometry();

export type Viewport = {
  /**
   * Draw this geometry from now on (undefined: nothing). The first geometry with points
   * is framed. `buffers` are its draw buffers when they were built elsewhere (the cook
   * worker, ADR 0020); without them the viewport builds them.
   */
  show(geometry: Geometry | undefined, buffers?: MeshBuffers): void;
  /** Draw the templated nodes' wire from now on (ADR 0022): segment ends from `templateLines`. Never picked. */
  showTemplate(lines: Float32Array): void;
  /** Move the camera so the current geometry fills the view, keeping its angle. */
  frame(): void;
  /** The camera now, for tests and for saving a view later. */
  camera(): Camera;
  /** The picked elements. */
  selection(): ComponentSelection;
  /** Replace the picked elements (and the class picked). */
  select(selection: ComponentSelection): void;
  /** Whether a left press picks (select mode) or tumbles (view mode). */
  setSelectMode(on: boolean): void;
  /** Start a selector: select mode, the picks given, Enter/Esc end it (`onSelectorEnd`). */
  startSelector(start: SelectorStart): void;
  /** End the selector without telling the app (it ended it), back to view mode. */
  endSelector(): void;
  /** Whether a selector is on. */
  selecting(): boolean;
  /** The display options now. */
  displayOptions(): DisplayOptions;
  /** Change display options; they are stored and the toolbar follows. */
  setDisplayOptions(options: DisplayOptions): void;
  dispose(): void;
};

export function mountViewport(container: HTMLElement, options: ViewportOptions = {}): Viewport {
  const canvas = document.createElement("canvas");
  canvas.className = "viewport-canvas";
  canvas.tabIndex = 0;
  container.append(canvas);

  const gl = canvas.getContext("webgl2", { antialias: true });
  if (gl === null) {
    canvas.remove();
    const message = document.createElement("div");
    message.className = "viewport-message";
    message.textContent = "WebGL2 is not available in this browser.";
    container.append(message);
    const none: ComponentSelection = { type: "primitive", elements: [] };
    return {
      show() {},
      showTemplate() {},
      frame() {},
      camera: () => DEFAULT_CAMERA,
      selection: () => none,
      select() {},
      setSelectMode() {},
      startSelector() {},
      endSelector() {},
      selecting: () => false,
      displayOptions: () => loadDisplayOptions(options.storage ?? defaultStorage()),
      setDisplayOptions() {},
      dispose: () => message.remove(),
    };
  }

  const renderer = createRenderer(gl);
  let camera: Camera = DEFAULT_CAMERA;
  let geometry: Geometry | undefined;
  let framedOnce = false;
  let pending = 0;
  let selectMode = false;
  let selection: ComponentSelection = { type: "primitive", elements: [] };
  let selector: { readonly prompt: string; readonly types: readonly ComponentType[] } | undefined;

  const hud = document.createElement("div");
  hud.className = "viewport-hud";
  const box = document.createElement("div");
  box.className = "viewport-box";
  box.hidden = true;
  const labels = document.createElement("canvas");
  labels.className = "viewport-labels";
  const gizmo = document.createElement("canvas");
  gizmo.className = "viewport-gizmo";
  gizmo.title = "Click an axis to look along it; drag to tumble. Space+2 top, Space+3 front, Space+4 right, Space+1 back";
  container.append(labels, hud, box, gizmo);
  /** The free view before the last axis view (Space+1 returns to it), and the angles of that axis view. */
  let beforeAxis: Camera | undefined;
  let axisAngles: { readonly yaw: number; readonly pitch: number } | undefined;
  let spaceHeld = false;

  const storage = options.storage ?? defaultStorage();
  let display: DisplayOptions = loadDisplayOptions(storage);
  const toolbar = mountToolbar(container, [
    { id: "points", title: "Points", icon: ICONS.points, active: (o) => o.points, press: () => setDisplayOptions({ ...display, points: !display.points }) },
    { id: "pointNumbers", title: "Point numbers", icon: ICONS.pointNumbers, active: (o) => o.pointNumbers, press: () => setDisplayOptions({ ...display, pointNumbers: !display.pointNumbers }) },
    { id: "primitiveNumbers", title: "Primitive numbers", icon: ICONS.primitiveNumbers, active: (o) => o.primitiveNumbers, press: () => setDisplayOptions({ ...display, primitiveNumbers: !display.primitiveNumbers }) },
    { id: "shading", title: "Shading (W)", icon: ICONS.shading, state: (o) => SHADING_NAMES[o.shading], press: cycleShading },
    { id: "projection", title: "Projection (O)", icon: ICONS.projection, press: () => toggleProjection() },
    { id: "home", title: "Home (H)", icon: ICONS.home, press: () => home() },
    { id: "frame", title: "Frame selection, else everything (F)", icon: ICONS.frame, press: () => frameSelection() },
  ]);
  toolbar.refresh(display);
  renderer.setDisplay({ points: display.points, shading: display.shading });

  function setDisplayOptions(next: DisplayOptions): void {
    display = next;
    saveDisplayOptions(storage, display);
    toolbar.refresh(display);
    renderer.setDisplay({ points: display.points, shading: display.shading });
    redraw();
  }

  /** Point and primitive numbers on the 2D overlay; those behind the mesh are left out unless shading is wireframe. */
  function cycleShading(): void {
    setDisplayOptions({ ...display, shading: nextShading(display.shading) });
  }

  function drawLabels(width: number, height: number, ratio: number): void {
    if (labels.width !== width || labels.height !== height) {
      labels.width = width;
      labels.height = height;
    }
    const context = labels.getContext("2d");
    context?.clearRect(0, 0, width, height);
    let count = 0;
    const shownNumbers = { point: display.pointNumbers, primitive: display.primitiveNumbers };
    if (context !== null && geometry !== undefined && (shownNumbers.point || shownNumbers.primitive)) {
      const cssWidth = canvas.clientWidth;
      const cssHeight = canvas.clientHeight;
      const view = screenView(camera, cssWidth, cssHeight);
      const projected = projectPoints(geometry, view, cssWidth, cssHeight);
      const depth = display.shading === "wireframe" ? undefined : renderer.readDepth(camera, width, height);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.font = "10px ui-monospace, Menlo, monospace";
      context.textBaseline = "top";
      context.shadowColor = "#000";
      context.shadowBlur = 2;
      for (const type of ["point", "primitive"] as const) {
        if (!shownNumbers[type]) continue;
        const all = numberLabels(geometry, type, projected, view, cssWidth, cssHeight, MAX_LABELS);
        const shown = depth === undefined ? all : visibleLabels(all, depth, ratio);
        context.fillStyle = LABEL_COLORS[type];
        for (const label of shown) context.fillText(label.text, label.x, label.y);
        count += shown.length;
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
    }
    labels.dataset.labels = String(count);
  }

  function showHud(): void {
    const what = selection.type === "point" ? "points" : selection.type === "edge" ? "edges" : "primitives";
    const count = selection.elements.length;
    const commands = selection.type === "edge" ? "G group" : "Del blast · G group";
    if (selector !== undefined) {
      const keys = selector.types.map((type) => (type === "point" ? "2 points" : type === "edge" ? "3 edges" : "4 primitives"));
      const switching = keys.length > 1 ? ` · ${keys.join(" · ")}` : "";
      hud.textContent = `${selector.prompt}: select ${what} · ${count} selected${switching} · Enter accept · Esc cancel`;
      return;
    }
    hud.textContent = selectMode
      ? `Select ${what} · ${count} selected · 2 points · 3 edges · 4 primitives · Alt+drag tumbles · ${commands} · Esc view`
      : count > 0
        ? `${count} ${what} selected · S select · ${commands}`
        : "S to select";
  }

  function setSelection(next: ComponentSelection): void {
    selection = next;
    renderer.setHighlight(geometry === undefined || next.elements.length === 0 ? NO_HIGHLIGHT : highlightBuffers(geometry, next.type, next.elements));
    showHud();
    redraw();
  }

  function redraw(): void {
    if (pending !== 0) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      renderer.draw(camera, width, height);
      drawLabels(width, height, ratio);
      drawGizmo(ratio);
      showProjection();
    });
  }

  function aspect(): number {
    return canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : 1;
  }

  /** Frame everything, keeping the angle. */
  function frame(): void {
    camera = frameBounds(camera, geometry === undefined ? undefined : geometryBounds(geometry), aspect());
    redraw();
  }

  /** Look along an axis, framing everything; the view before is kept for Space+1 unless it was an axis view itself. */
  function lookAlong(axis: ViewAxis): void {
    const inAxisView = axisAngles !== undefined && camera.yaw === axisAngles.yaw && camera.pitch === axisAngles.pitch;
    if (!inAxisView) beforeAxis = camera;
    camera = axisView(camera, axis, geometry === undefined ? undefined : geometryBounds(geometry), aspect());
    axisAngles = { yaw: camera.yaw, pitch: camera.pitch };
    redraw();
  }

  /** The projection button shows the camera's projection: on in orthographic, the name in its tooltip. */
  function showProjection(): void {
    const button = container.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="projection"]');
    if (button === null) return;
    button.dataset["state"] = camera.projection;
    setTip(button, `Projection (O): ${camera.projection}`);
    button.classList.toggle("active", camera.projection === "orthographic");
    button.setAttribute("aria-pressed", String(camera.projection === "orthographic"));
  }

  /** O: perspective ↔ orthographic, the target looking the same size. */
  function toggleProjection(): void {
    camera = withProjection(camera, camera.projection === "perspective" ? "orthographic" : "perspective");
    redraw();
  }

  /** Space+1: back to the free view before the last axis view. */
  function backToFreeView(): void {
    if (beforeAxis === undefined) return;
    camera = beforeAxis;
    axisAngles = undefined;
    redraw();
  }

  function drawGizmo(ratio: number): void {
    const size = Math.round(GIZMO_SIZE * ratio);
    if (gizmo.width !== size || gizmo.height !== size) {
      gizmo.width = size;
      gizmo.height = size;
    }
    const context = gizmo.getContext("2d");
    if (context === null) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, GIZMO_SIZE, GIZMO_SIZE);
    const ends = gizmoLayout(camera, GIZMO_SIZE);
    const centre = GIZMO_SIZE / 2;
    const radius = GIZMO_SIZE * GIZMO_RADIUS;
    context.lineWidth = 2;
    for (const end of ends) {
      const color = AXIS_COLORS[end.axis[1] as "x" | "y" | "z"];
      if (end.axis[0] === "+") {
        context.strokeStyle = color;
        context.beginPath();
        context.moveTo(centre, centre);
        context.lineTo(end.x, end.y);
        context.stroke();
      }
      drawGizmoEnd(context, end, color, radius);
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawGizmoEnd(context: CanvasRenderingContext2D, end: GizmoEnd, color: string, radius: number): void {
    const positive = end.axis[0] === "+";
    context.beginPath();
    context.arc(end.x, end.y, positive ? radius : radius * 0.8, 0, Math.PI * 2);
    context.globalAlpha = end.toward < -0.2 ? 0.65 : 1;
    context.fillStyle = positive ? color : "#2a2c31";
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 1.5;
    context.stroke();
    if (positive) {
      context.fillStyle = "#15161a";
      context.font = "bold 10px ui-sans-serif, system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(end.axis[1]?.toUpperCase() ?? "", end.x, end.y + 0.5);
    }
    context.globalAlpha = 1;
  }

  let gizmoDrag: { x: number; y: number; startX: number; startY: number; pointer: number } | undefined;

  function onGizmoDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    canvas.focus();
    gizmo.setPointerCapture(event.pointerId);
    gizmoDrag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, pointer: event.pointerId };
  }

  function onGizmoMove(event: PointerEvent): void {
    if (gizmoDrag === undefined || event.pointerId !== gizmoDrag.pointer) return;
    if (Math.hypot(event.clientX - gizmoDrag.startX, event.clientY - gizmoDrag.startY) < CLICK_SLOP) return;
    camera = tumble(camera, event.clientX - gizmoDrag.x, event.clientY - gizmoDrag.y);
    gizmoDrag = { ...gizmoDrag, x: event.clientX, y: event.clientY };
    redraw();
  }

  function onGizmoUp(event: PointerEvent): void {
    if (gizmoDrag === undefined || event.pointerId !== gizmoDrag.pointer) return;
    const done = gizmoDrag;
    gizmoDrag = undefined;
    if (gizmo.hasPointerCapture(event.pointerId)) gizmo.releasePointerCapture(event.pointerId);
    if (Math.hypot(event.clientX - done.startX, event.clientY - done.startY) >= CLICK_SLOP) return;
    const rect = gizmo.getBoundingClientRect();
    const scale = rect.width > 0 ? GIZMO_SIZE / rect.width : 1;
    const axis = gizmoHit(gizmoLayout(camera, GIZMO_SIZE), (event.clientX - rect.left) * scale, (event.clientY - rect.top) * scale, GIZMO_SIZE);
    if (axis !== undefined) lookAlong(axis);
  }

  /** F: frame the selection when there is one, else everything. */
  function frameSelection(): void {
    const picked = geometry === undefined || selection.elements.length === 0 ? undefined : selectionBounds(geometry, selection);
    if (picked === undefined) return frame();
    camera = frameBounds(camera, picked, aspect());
    redraw();
  }

  /** H: the default camera, everything framed. */
  function home(): void {
    camera = homeCamera(geometry === undefined ? undefined : geometryBounds(geometry), aspect());
    redraw();
  }

  let drag: { gesture: PressGesture; x: number; y: number; startX: number; startY: number; pointer: number; event: PointerEvent } | undefined;

  /** The pointer's position in the canvas, CSS pixels. */
  function local(event: { clientX: number; clientY: number }): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function onPointerDown(event: PointerEvent): void {
    const gesture = selectMode ? selectModeGestureFor(event) : gestureFor(event);
    if (gesture === undefined) return;
    event.preventDefault();
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    drag = { gesture, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, pointer: event.pointerId, event };
  }

  function onPointerMove(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    if (drag.gesture === "select") {
      const [x0, y0] = local({ clientX: drag.startX, clientY: drag.startY });
      const [x1, y1] = local(event);
      box.hidden = Math.hypot(x1 - x0, y1 - y0) < CLICK_SLOP;
      Object.assign(box.style, { left: `${Math.min(x0, x1)}px`, top: `${Math.min(y0, y1)}px`, width: `${Math.abs(x1 - x0)}px`, height: `${Math.abs(y1 - y0)}px` });
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = { ...drag, x: event.clientX, y: event.clientY };
    camera = applyGesture(camera, drag.gesture as CameraGesture, dx, dy, canvas.clientHeight);
    redraw();
  }

  function onPointerUp(event: PointerEvent): void {
    if (drag === undefined || event.pointerId !== drag.pointer) return;
    const done = drag;
    drag = undefined;
    box.hidden = true;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (done.gesture === "select" && event.type === "pointerup") pick(done.event, event);
  }

  /** A click picks what is under it; a drag picks what is in the box. */
  function pick(down: PointerEvent, up: PointerEvent): void {
    if (geometry === undefined) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const [x0, y0] = local(down);
    const [x1, y1] = local(up);
    const mode = pickModeFor(down);
    const projected = projectPoints(geometry, screenView(camera, width, height), width, height);
    let picked: number[];
    if (Math.hypot(x1 - x0, y1 - y0) < CLICK_SLOP) {
      const hit =
        selection.type === "point"
          ? pickPoint(projected, x1, y1, POINT_RADIUS)
          : selection.type === "edge"
            ? pickEdge(geometry, projected, x1, y1, POINT_RADIUS)
            : pickPrimitive(geometry, cameraRay(camera, width, height, x1, y1), { projected, x: x1, y: y1, radius: POINT_RADIUS });
      picked = hit < 0 ? [] : [hit];
    } else {
      const rect: PixelRect = { x0, y0, x1, y1 };
      picked =
        selection.type === "point"
          ? pointsInRect(projected, rect)
          : selection.type === "edge"
            ? edgesInRect(geometry, projected, rect)
            : primitivesInRect(geometry, projected, rect);
    }
    setSelection({ type: selection.type, elements: applyPick(selection.elements, picked, mode) });
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    // Lines and pages are rare; treat them as a fixed number of pixels.
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    camera = dolly(camera, event.deltaY * scale);
    redraw();
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === " ") spaceHeld = false;
  }

  function onBlur(): void {
    spaceHeld = false;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === " ") {
      event.preventDefault();
      spaceHeld = true;
      return;
    }
    if (spaceHeld && (key === "1" || SPACE_VIEWS[key] !== undefined)) {
      event.preventDefault();
      const axis = SPACE_VIEWS[key];
      if (axis === undefined) backToFreeView();
      else lookAlong(axis);
      return;
    }
    if (key === "f") {
      event.preventDefault();
      frameSelection();
    } else if (key === "h") {
      event.preventDefault();
      home();
    } else if (key === "o") {
      event.preventDefault();
      toggleProjection();
    } else if (key === "w") {
      event.preventDefault();
      cycleShading();
    } else if (key === "s") {
      event.preventDefault();
      setSelectMode(true);
    } else if (key === "enter") {
      event.preventDefault();
      if (selector === undefined) options.onEnter?.();
      else finishSelector(true);
    } else if (key === "escape") {
      event.preventDefault();
      if (selector === undefined) setSelectMode(false);
      else finishSelector(false);
    } else if (key === "2" || key === "3" || key === "4") {
      event.preventDefault();
      const type: ComponentType = key === "2" ? "point" : key === "3" ? "edge" : "primitive";
      if (selector !== undefined && !selector.types.includes(type)) return;
      setSelectMode(true);
      if (type !== selection.type) setSelection({ type, elements: [] });
    } else if (selector === undefined && (key === "g" || ((key === "delete" || key === "backspace") && selection.elements.length > 0))) {
      // Edges can be grouped, not deleted (Blast works on points and primitives).
      if (selection.type === "edge" && key !== "g") return;
      event.preventDefault();
      options.onSelectionCommand?.(key === "g" ? "group" : "delete", withPairs(selection));
    }
  }

  function startSelector(start: SelectorStart): void {
    selector = { prompt: start.prompt, types: start.types };
    setSelectMode(true);
    setSelection(start.selection);
    canvas.focus();
  }

  function endSelector(): void {
    selector = undefined;
    setSelectMode(false);
  }

  function finishSelector(accepted: boolean): void {
    const picked = withPairs(selection);
    endSelector();
    options.onSelectorEnd?.(accepted, picked);
  }

  /** An edge selection with its point pairs, for the app to name; others as they are. */
  function withPairs(chosen: ComponentSelection): ComponentSelection {
    if (chosen.type !== "edge" || geometry === undefined) return chosen;
    const edges = geometryEdges(geometry);
    const pairs: number[] = [];
    for (const e of chosen.elements) if (e * 2 < edges.length) pairs.push(edges[e * 2] as number, edges[e * 2 + 1] as number);
    return { ...chosen, pairs };
  }

  function setSelectMode(on: boolean): void {
    selectMode = on;
    canvas.classList.toggle("selecting", on);
    showHud();
  }

  const onContextMenu = (event: Event): void => event.preventDefault();
  const resize = new ResizeObserver(redraw);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("blur", onBlur);
  gizmo.addEventListener("pointerdown", onGizmoDown);
  gizmo.addEventListener("pointermove", onGizmoMove);
  gizmo.addEventListener("pointerup", onGizmoUp);
  gizmo.addEventListener("pointercancel", onGizmoUp);
  canvas.addEventListener("contextmenu", onContextMenu);
  resize.observe(canvas);
  showHud();
  redraw();

  return {
    show(next, buffers) {
      const before = geometry;
      geometry = next;
      renderer.setMesh(buffers ?? meshBuffers(next ?? EMPTY));
      // The same element numbers mean the same elements only while the counts hold.
      const kept =
        before !== undefined &&
        next !== undefined &&
        before.points.count === next.points.count &&
        before.primitives.count === next.primitives.count &&
        (selection.type !== "edge" || geometryEdges(before).length === geometryEdges(next).length);
      setSelection(kept ? selection : { type: selection.type, elements: [] });
      if (!framedOnce && next !== undefined && next.points.count > 0) {
        framedOnce = true;
        camera = frameBounds(camera, geometryBounds(next), aspect());
      }
      redraw();
    },
    showTemplate(lines) {
      renderer.setTemplate(lines);
      redraw();
    },
    frame,
    camera: () => camera,
    selection: () => selection,
    select: setSelection,
    setSelectMode,
    startSelector,
    endSelector,
    selecting: () => selector !== undefined,
    displayOptions: () => display,
    setDisplayOptions,
    dispose() {
      resize.disconnect();
      hud.remove();
      box.remove();
      labels.remove();
      gizmo.remove();
      toolbar.dispose();
      if (pending !== 0) cancelAnimationFrame(pending);
      renderer.dispose();
      canvas.remove();
    },
  };
}

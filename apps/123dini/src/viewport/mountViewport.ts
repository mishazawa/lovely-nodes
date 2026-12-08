// The DOM edge of the viewport: a canvas in a container, holding what the view shows
// (geometry, camera, selection, selector, display options) and acting on its input. It
// draws the geometry it is given and knows nothing about the graph: what a selection is
// used for (Delete makes a Blast) is the app's, through `onSelectionCommand`.
// Its parts: input (viewportInput.ts; the key map in viewportKeys.ts), the camera moves
// (viewCamera.ts), the number labels (labelOverlay.ts), the axis gizmo (gizmoOverlay.ts),
// the redraw loop (redrawLoop.ts),
// and a toolbar along the right edge with the display options (ADR 0018), kept in
// localStorage.
import { emptyGeometry, type Geometry } from "../geometry/index.js";
import { geometryBounds, selectionBounds } from "./bounds.js";
import { frameBounds } from "./camera.js";
import { loadDisplayOptions, nextShading, saveDisplayOptions, type DisplayOptions, type OptionStorage } from "./displayOptions.js";
import { mountGizmo } from "./gizmoOverlay.js";
import { mountLabelOverlay } from "./labelOverlay.js";
import { highlightBuffers, meshBuffers, NO_HIGHLIGHT } from "./meshBuffers.js";
import { noWebGlViewport } from "./noWebGl.js";
import type { ComponentType } from "./picking.js";
import { redrawLoop } from "./redrawLoop.js";
import { createRenderer } from "./renderer.js";
import { keptSelection, pickedSelection, withPairs } from "./selectionPicks.js";
import { ICONS, mountToolbar, showProjection } from "./toolbar.js";
import { viewCamera } from "./viewCamera.js";
import { mountViewportInput } from "./viewportInput.js";
import { hudText, type KeyAction } from "./viewportKeys.js";
import type { ComponentSelection, SelectorStart, Viewport, ViewportOptions } from "./viewportTypes.js";

export type { ComponentSelection, SelectionCommand, SelectorStart, Viewport, ViewportOptions } from "./viewportTypes.js";

const SHADING_NAMES = { wireframe: "wireframe", shaded: "shaded", shadedWire: "shaded + wire" } as const;
const EMPTY = emptyGeometry();

/** localStorage, or undefined where reading it throws (some privacy modes). */
function defaultStorage(): OptionStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function mountViewport(container: HTMLElement, options: ViewportOptions = {}): Viewport {
  const canvas = document.createElement("canvas");
  canvas.className = "viewport-canvas";
  canvas.tabIndex = 0;
  container.append(canvas);
  const storage = options.storage ?? defaultStorage();

  const gl = canvas.getContext("webgl2", { antialias: true });
  if (gl === null) {
    canvas.remove();
    return noWebGlViewport(container, storage);
  }

  const renderer = createRenderer(gl);
  let geometry: Geometry | undefined;
  let framedOnce = false;
  let selectMode = false;
  let selection: ComponentSelection = { type: "primitive", elements: [] };
  let selector: { readonly prompt: string; readonly types: readonly ComponentType[] } | undefined;
  const aspect = (): number => (canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : 1);
  const camera = viewCamera({ aspect, bounds: () => (geometry === undefined ? undefined : geometryBounds(geometry)), redraw: () => redraw() });

  const labels = mountLabelOverlay(container);
  const hud = document.createElement("div");
  hud.className = "viewport-hud";
  container.append(hud);
  const input = mountViewportInput(canvas, container, {
    selectMode: () => selectMode,
    camera: camera.get,
    setCamera: camera.set,
    pick: (drag, mode) => {
      if (geometry !== undefined) setSelection(pickedSelection(geometry, camera.get(), selection, drag, mode));
    },
    keyState: () => ({ selector: selector?.types, selection }),
    act,
  });
  const gizmo = mountGizmo(container, { camera: camera.get, setCamera: camera.set, lookAlong: camera.lookAlong, focus: () => canvas.focus() });

  let display: DisplayOptions = loadDisplayOptions(storage);
  const toggle = (option: "points" | "pointNumbers" | "primitiveNumbers") => () => setDisplayOptions({ ...display, [option]: !display[option] });
  const toolbar = mountToolbar(container, [
    { id: "points", title: "Points", icon: ICONS.points, active: (o) => o.points, press: toggle("points") },
    { id: "pointNumbers", title: "Point numbers", icon: ICONS.pointNumbers, active: (o) => o.pointNumbers, press: toggle("pointNumbers") },
    { id: "primitiveNumbers", title: "Primitive numbers", icon: ICONS.primitiveNumbers, active: (o) => o.primitiveNumbers, press: toggle("primitiveNumbers") },
    { id: "shading", title: "Shading (W)", icon: ICONS.shading, state: (o) => SHADING_NAMES[o.shading], press: cycleShading },
    { id: "projection", title: "Projection (O)", icon: ICONS.projection, press: () => camera.toggleProjection() },
    { id: "home", title: "Home (H)", icon: ICONS.home, press: () => camera.home() },
    { id: "frame", title: "Frame selection, else everything (F)", icon: ICONS.frame, press: () => frameSelection() },
  ]);
  toolbar.refresh(display);
  renderer.setDisplay({ points: display.points, shading: display.shading });

  const loop = redrawLoop(canvas, (size) => {
    const now = camera.get();
    renderer.draw(now, size.width, size.height);
    labels.draw({ ...size, geometry, camera: now, display, readDepth: () => renderer.readDepth(now, size.width, size.height) });
    gizmo.draw(size.ratio);
    showProjection(container, now.projection);
  });
  const redraw = loop.request;

  function setDisplayOptions(next: DisplayOptions): void {
    display = next;
    saveDisplayOptions(storage, display);
    toolbar.refresh(display);
    renderer.setDisplay({ points: display.points, shading: display.shading });
    redraw();
  }

  function cycleShading(): void {
    setDisplayOptions({ ...display, shading: nextShading(display.shading) });
  }

  function showHud(): void {
    hud.textContent = hudText(selection, selectMode, selector);
  }

  function setSelection(next: ComponentSelection): void {
    selection = next;
    renderer.setHighlight(geometry === undefined || next.elements.length === 0 ? NO_HIGHLIGHT : highlightBuffers(geometry, next.type, next.elements));
    showHud();
    redraw();
  }

  /** F: frame the selection when there is one, else everything. */
  function frameSelection(): void {
    camera.frame(geometry === undefined || selection.elements.length === 0 ? undefined : selectionBounds(geometry, selection));
  }

  function act(action: KeyAction): void {
    switch (action.type) {
      case "lookAlong":
        return camera.lookAlong(action.axis);
      case "freeView":
        return camera.backToFreeView();
      case "frameSelection":
        return frameSelection();
      case "home":
        return camera.home();
      case "toggleProjection":
        return camera.toggleProjection();
      case "cycleShading":
        return cycleShading();
      case "selectMode":
        return setSelectMode(action.on);
      case "pickClass":
        setSelectMode(true);
        if (action.component !== selection.type) setSelection({ type: action.component, elements: [] });
        return;
      case "askSelector":
        return options.onEnter?.();
      case "endSelector":
        return finishSelector(action.accepted);
      case "command":
        return options.onSelectionCommand?.(action.command, withPairs(geometry, selection));
      case "holdSpace":
      case "none":
        return;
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
    const picked = withPairs(geometry, selection);
    endSelector();
    options.onSelectorEnd?.(accepted, picked);
  }

  function setSelectMode(on: boolean): void {
    selectMode = on;
    canvas.classList.toggle("selecting", on);
    showHud();
  }

  const resize = new ResizeObserver(redraw);
  resize.observe(canvas);
  showHud();
  redraw();

  return {
    show(next, buffers) {
      const before = geometry;
      geometry = next;
      renderer.setMesh(buffers ?? meshBuffers(next ?? EMPTY));
      setSelection(keptSelection(before, next, selection));
      if (!framedOnce && next !== undefined && next.points.count > 0) {
        framedOnce = true;
        camera.set(frameBounds(camera.get(), geometryBounds(next), aspect()));
      }
      redraw();
    },
    showTemplate(lines) {
      renderer.setTemplate(lines);
      redraw();
    },
    frame: () => camera.frame(),
    camera: camera.get,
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
      input.dispose();
      labels.dispose();
      gizmo.dispose();
      toolbar.dispose();
      loop.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

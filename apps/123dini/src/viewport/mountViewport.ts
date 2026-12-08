// The DOM edge of the viewport: a canvas in a container, holding what the view shows
// (geometry, camera, selection, selector, display options) and acting on its input. It
// draws the geometry it is given and knows nothing about the graph: what a selection is
// used for (Delete makes a Blast) is the app's, through `onSelectionCommand`.
// Its parts: input (viewportInput.ts; the key map in viewportKeys.ts), the camera moves
// (viewCamera.ts), the number labels (labelOverlay.ts), the axis gizmo (gizmoOverlay.ts),
// the redraw loop (redrawLoop.ts), the UV view (uvView.ts, ADR 0025: the geometry laid
// out in uv with a camera of its own, picks mapped back to the geometry's numbers),
// and a toolbar along the right edge with the display options (ADR 0018), kept in
// localStorage.
import { emptyGeometry, uvGeometry, type Geometry, type UvGeometry } from "../geometry/index.js";
import { geometryBounds, selectionBounds } from "./bounds.js";
import { frameBounds, type Camera } from "./camera.js";
import { loadDisplayOptions, nextShading, saveDisplayOptions, type DisplayOptions, type FlagOption, type OptionStorage } from "./displayOptions.js";
import { mountGizmo } from "./gizmoOverlay.js";
import { mountLabelOverlay } from "./labelOverlay.js";
import { highlightBuffers, meshBuffers, NO_HIGHLIGHT, type MeshBuffers } from "./meshBuffers.js";
import { noWebGlViewport } from "./noWebGl.js";
import type { ComponentType } from "./picking.js";
import { redrawLoop } from "./redrawLoop.js";
import { createRenderer } from "./renderer.js";
import { keptSelection, pickedSelection, withPairs } from "./selectionPicks.js";
import { ICONS, mountToolbar, showProjection } from "./toolbar.js";
import { picksToSource, picksToUv, uvCamera, uvHomeCamera } from "./uvView.js";
import { viewCamera, type ViewCamera } from "./viewCamera.js";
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
  let display: DisplayOptions = loadDisplayOptions(storage);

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
  const camera3d = viewCamera({ aspect, bounds: () => (geometry === undefined ? undefined : geometryBounds(geometry)), redraw: () => redraw() });
  const cameraUv = viewCamera({ aspect, bounds: () => uvBounds(), redraw: () => redraw(), constrain: uvCamera });
  /** The uv layout of `geometry`, built when the UV view first needs it. */
  let uvLayout: { readonly of: Geometry; readonly uv: UvGeometry } | undefined;
  let uvFramedOnce = false;

  /** The UV view's geometry for the current one, made once per geometry. */
  function uvOf(source: Geometry): UvGeometry {
    if (uvLayout?.of !== source) uvLayout = { of: source, uv: uvGeometry(source) };
    return uvLayout.uv;
  }
  function uvBounds() {
    if (geometry === undefined) return undefined;
    const uv = uvOf(geometry);
    return uv.hasUv && uv.geometry.points.count > 0 ? geometryBounds(uv.geometry) : undefined;
  }
  /** The camera of the view shown: 3D, or the UV view's. */
  const camera: ViewCamera = {
    get: () => active().get(),
    set: (next: Camera) => active().set(next),
    frame: (bounds) => active().frame(bounds),
    home: () => (display.uvView ? cameraUv.set(uvHomeCamera(uvBounds(), aspect())) : camera3d.home()),
    toggleProjection: () => active().toggleProjection(),
    lookAlong: (axis) => active().lookAlong(axis),
    backToFreeView: () => active().backToFreeView(),
  };
  function active(): ViewCamera {
    return display.uvView ? cameraUv : camera3d;
  }
  /** What is drawn and picked: the geometry, or in the UV view its uv layout. */
  function shown(): Geometry | undefined {
    return geometry === undefined || !display.uvView ? geometry : uvOf(geometry).geometry;
  }
  /** The selection in the numbers of what is drawn. */
  function shownSelection(of: ComponentSelection): ComponentSelection {
    return geometry === undefined || !display.uvView ? of : picksToUv(uvOf(geometry), geometry, of);
  }

  const labels = mountLabelOverlay(container);
  const hud = document.createElement("div");
  hud.className = "viewport-hud";
  container.append(hud);
  const input = mountViewportInput(canvas, container, {
    selectMode: () => selectMode,
    camera: camera.get,
    setCamera: camera.set,
    pick: (drag, mode) => {
      const drawn = shown();
      if (geometry === undefined || drawn === undefined) return;
      const picked = pickedSelection(drawn, camera.get(), shownSelection(selection), drag, mode);
      setSelection(display.uvView ? picksToSource(uvOf(geometry), geometry, picked) : picked);
    },
    keyState: () => ({ selector: selector?.types, selection }),
    act,
  });
  const gizmo = mountGizmo(container, { camera: camera.get, setCamera: camera.set, lookAlong: camera.lookAlong, focus: () => canvas.focus() });

  const toggle = (option: FlagOption) => () => setDisplayOptions({ ...display, [option]: !display[option] });
  const toolbar = mountToolbar(container, [
    { id: "points", title: "Points", icon: ICONS.points, active: (o) => o.points, press: toggle("points") },
    { id: "pointNumbers", title: "Point numbers", icon: ICONS.pointNumbers, active: (o) => o.pointNumbers, press: toggle("pointNumbers") },
    { id: "primitiveNumbers", title: "Primitive numbers", icon: ICONS.primitiveNumbers, active: (o) => o.primitiveNumbers, press: toggle("primitiveNumbers") },
    { id: "shading", title: "Shading (W)", icon: ICONS.shading, state: (o) => SHADING_NAMES[o.shading], press: cycleShading },
    { id: "checker", title: "UV checker", icon: ICONS.checker, active: (o) => o.checker, press: toggle("checker") },
    { id: "uvView", title: "UV view (U)", icon: ICONS.uvView, active: (o) => o.uvView, press: toggleUvView },
    { id: "projection", title: "Projection (O)", icon: ICONS.projection, press: () => camera.toggleProjection() },
    { id: "home", title: "Home (H)", icon: ICONS.home, press: () => camera.home() },
    { id: "frame", title: "Frame selection, else everything (F)", icon: ICONS.frame, press: () => frameSelection() },
  ]);
  toolbar.refresh(display);
  renderer.setDisplay(display);
  container.classList.toggle("uv-view", display.uvView);

  const loop = redrawLoop(canvas, (size) => {
    const now = camera.get();
    renderer.draw(now, size.width, size.height);
    const uv = display.uvView && geometry !== undefined ? uvOf(geometry) : undefined;
    labels.draw({ ...size, geometry: shown(), pointNumbers: uv?.sourcePoint, camera: now, display, readDepth: () => renderer.readDepth(now, size.width, size.height) });
    gizmo.draw(size.ratio);
    showProjection(container, now.projection);
  });
  const redraw = loop.request;

  function setDisplayOptions(next: DisplayOptions): void {
    const switchedView = next.uvView !== display.uvView;
    display = next;
    saveDisplayOptions(storage, display);
    toolbar.refresh(display);
    renderer.setDisplay(display);
    container.classList.toggle("uv-view", display.uvView);
    if (switchedView) showShown();
    else redraw();
  }

  function toggleUvView(): void {
    setDisplayOptions({ ...display, uvView: !display.uvView });
  }

  /** Hands the renderer what the view shows now: the geometry (its buffers when given) or its uv layout; frames the UV view the first time it has uv. */
  function showShown(buffers?: MeshBuffers): void {
    const drawn = shown();
    renderer.setMesh(display.uvView || buffers === undefined ? meshBuffers(drawn ?? EMPTY) : buffers);
    if (display.uvView && !uvFramedOnce && uvBounds() !== undefined) {
      uvFramedOnce = true;
      camera.home();
    }
    setSelection(selection);
  }

  function cycleShading(): void {
    setDisplayOptions({ ...display, shading: nextShading(display.shading) });
  }

  function showHud(): void {
    const noUv = (display.checker || display.uvView) && geometry !== undefined && geometry.points.count > 0 && !uvOf(geometry).hasUv;
    hud.textContent = hudText(selection, selectMode, selector) + (noUv ? " · no uv" : "");
  }

  function setSelection(next: ComponentSelection): void {
    selection = next;
    const drawn = shown();
    const inView = shownSelection(next);
    renderer.setHighlight(drawn === undefined || inView.elements.length === 0 ? NO_HIGHLIGHT : highlightBuffers(drawn, inView.type, inView.elements));
    showHud();
    redraw();
  }

  /** F: frame the selection when there is one, else everything. */
  function frameSelection(): void {
    const drawn = shown();
    camera.frame(drawn === undefined || selection.elements.length === 0 ? undefined : selectionBounds(drawn, shownSelection(selection)));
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
      case "toggleUvView":
        return toggleUvView();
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
      selection = keptSelection(before, next, selection);
      showShown(buffers);
      if (!framedOnce && next !== undefined && next.points.count > 0) {
        framedOnce = true;
        camera3d.set(frameBounds(camera3d.get(), geometryBounds(next), aspect()));
      }
      showHud();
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

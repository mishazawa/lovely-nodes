import { validate, type NodeTypeRegistry, type Problem, type Store } from "@lovely-nodes/core";
import { autoLayout } from "./auto-layout.js";
import { drawScene } from "./draw-svg.js";
import type { Point } from "./geometry.js";
import { followLayoutEvents, type Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type Scene, type Selection } from "./scene.js";
import { installNetworkViewStyles } from "./styles.js";
import { frameView, initialView, panView, zoomView, type View } from "./view.js";

export type NetworkViewOptions = {
  /** The element the view fills; it gets the `ln-network` class and an `<svg>` child. */
  readonly element: HTMLElement;
  readonly store: Store;
  readonly types: NodeTypeRegistry;
  /** Positions to start from (e.g. restored from storage); missing ones are auto-laid out. */
  readonly layout?: Layout;
  /** A view to start from; without one, the network is framed on mount. */
  readonly view?: View;
};

export type NetworkView = {
  readonly getLayout: () => Layout;
  readonly getView: () => View;
  readonly getScene: () => Scene;
  /** Frames every node of the current network, as the H key does. */
  readonly frameAll: () => void;
  /** Removes listeners and the svg. */
  readonly destroy: () => void;
};

/** Wheel delta (pixels) to zoom factor: one notch of ~100 px zooms ~20 %. */
const WHEEL_ZOOM_RATE = 0.002;

/**
 * The stateful edge of the network view: holds layout, view and selection,
 * follows the store's events, draws the scene and handles pan and zoom.
 * Talks to core only through the store.
 */
export function mountNetworkView(options: NetworkViewOptions): NetworkView {
  const { element, store, types } = options;
  const document = element.ownerDocument;
  const window = document.defaultView;
  if (window === null) throw new Error("mountNetworkView: element is not in a window");
  installNetworkViewStyles(document);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const pathLabel = document.createElement("div");
  pathLabel.className = "ln-path";
  element.classList.add("ln-network");
  element.tabIndex = 0;
  element.append(svg, pathLabel);

  let view: View = options.view ?? initialView();
  let layout: Layout = options.layout ?? {};
  const selection: Selection = EMPTY_SELECTION;
  let problems: readonly Problem[] = validate(store.getGraph(), types);
  let current: Scene = buildScene();
  drawCurrent();

  let pan: { pointerId: number; last: Point } | null = null;
  let spaceHeld = false;
  let hovered = false;

  /** Places any node that has no position yet, then computes the scene. */
  function buildScene(): Scene {
    const graph = store.getGraph();
    layout = autoLayout(graph, layout, view.network);
    return scene({ graph, types, layout, view, selection, problems });
  }

  function drawCurrent(): void {
    drawScene(svg, current);
    pathLabel.textContent = view.network;
  }

  function render(): void {
    current = buildScene();
    drawCurrent();
  }

  function frameAll(): void {
    const rect = svg.getBoundingClientRect();
    view = frameView(view, current.bounds, { width: rect.width, height: rect.height });
    render();
  }

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = svg.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  const unsubscribe = store.subscribe((batch) => {
    layout = followLayoutEvents(layout, batch.events);
    problems = validate(batch.graph, types);
    render();
  });

  function onPointerDown(event: PointerEvent): void {
    const middle = event.button === 1;
    const spaceDrag = event.button === 0 && spaceHeld;
    if (!middle && !spaceDrag) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    pan = { pointerId: event.pointerId, last: localPoint(event) };
    svg.setPointerCapture(event.pointerId);
    element.classList.add("ln-panning");
  }

  function onPointerMove(event: PointerEvent): void {
    if (pan === null || event.pointerId !== pan.pointerId) return;
    const point = localPoint(event);
    view = panView(view, point.x - pan.last.x, point.y - pan.last.y);
    pan = { pointerId: pan.pointerId, last: point };
    render();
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
    if (isTyping(event.target)) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!spaceHeld) {
        spaceHeld = true;
        element.classList.add("ln-pan-ready");
      }
      return;
    }
    if (event.key.toLowerCase() === "h" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      frameAll();
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") releaseSpace();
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
  };

  svg.addEventListener("pointerdown", onPointerDown);
  svg.addEventListener("pointermove", onPointerMove);
  svg.addEventListener("pointerup", endPan);
  svg.addEventListener("pointercancel", endPan);
  svg.addEventListener("wheel", onWheel, { passive: false });
  svg.addEventListener("auxclick", onAuxClick);
  element.addEventListener("pointerenter", onEnter);
  element.addEventListener("pointerleave", onLeave);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", releaseSpace);

  if (options.view === undefined) frameAll();

  return {
    getLayout: () => layout,
    getView: () => view,
    getScene: () => current,
    frameAll,
    destroy() {
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseSpace);
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("pointerleave", onLeave);
      svg.remove();
      pathLabel.remove();
      element.classList.remove("ln-network", "ln-panning", "ln-pan-ready");
    },
  };
}

function isTyping(target: EventTarget | null): boolean {
  if (target === null || !("tagName" in target)) return false;
  const tag = String(target.tagName).toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return "isContentEditable" in target && target.isContentEditable === true;
}

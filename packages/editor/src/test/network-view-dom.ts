import { createStore, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { userEvent } from "vitest/browser";
import type { BoxesAndNotes } from "../boxes-notes.js";
import { createEditorStore } from "../editor-store.js";
import type { Point, Rect } from "../geometry.js";
import type { Layout } from "../layout.js";
import { mountNetworkView } from "../network-view.js";
import type { NodeIcon } from "../node-icon.js";
import type { NodeTool } from "../node-tool.js";
import type { SceneNode } from "../scene.js";
import { installNetworkViewStyles } from "../styles.js";
import { toScreen } from "../view.js";
import { subnetTypes } from "./subnet-fixtures.js";

/** Helpers of the network view's DOM tests (`*.dom.test.ts`, ADR 0025). */

const cleanups: (() => void)[] = [];

/** Takes down every view `mountTestView` mounted; call it after each test. */
export function unmountTestViews(): void {
  for (const cleanup of cleanups.splice(0)) cleanup();
}

/** Cmd on macOS, Ctrl elsewhere: the keymap's `Mod`, as a `userEvent.keyboard` key name. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";

export function centreOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * Mounts a network view 800 × 500 px in the page's corner over `graph`, the root
 * network shown at scale 1 with no offset, so a network point is the same
 * number of canvas pixels until a test pans or zooms. The pointer helpers
 * take network points and send real mouse input to the canvas.
 */
export function mountTestView(
  graph: Graph,
  layout: Layout,
  boxes: BoxesAndNotes = {},
  tools: readonly NodeTool[] = [],
  extra: { readonly types?: NodeTypeRegistry; readonly nodeIcon?: NodeIcon } = {},
) {
  const types = extra.types ?? subnetTypes;
  installNetworkViewStyles(document);
  const element = document.createElement("div");
  element.style.cssText = "position: fixed; left: 0; top: 0; width: 800px; height: 500px;";
  const outside = document.createElement("input");
  outside.style.cssText = "position: fixed; left: 820px; top: 20px; width: 120px;";
  document.body.append(element, outside);
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({
    store,
    types,
    data: { layout, boxes, navigation: { network: "/", views: { "/": { x: 0, y: 0, scale: 1 } } } },
    tools,
  });
  const messages: string[] = [];
  editorStore.subscribe((notification) => {
    if (notification.message !== null) messages.push(notification.message);
  });
  const view = mountNetworkView({ element, editorStore, nodeIcon: extra.nodeIcon });
  cleanups.push(() => {
    view.destroy();
    editorStore.destroy();
    element.remove();
    outside.remove();
  });
  const canvas = element.querySelector("canvas");
  if (canvas === null) throw new Error("the network view has no canvas");

  /** Where a network point is on the canvas, in its pixels, for the view as it is now. */
  function onCanvas(point: Point): Point {
    return toScreen(editorStore.getScene().view, point);
  }

  function sceneNode(path: Path): SceneNode {
    const found = editorStore.getScene().nodes.find((candidate) => candidate.path === path);
    if (found === undefined) throw new Error(`no node ${path} in the scene`);
    return found;
  }

  async function moveTo(point: Point): Promise<void> {
    await userEvent.pointer({ target: canvas!, coords: onCanvas(point) });
  }

  async function press(point: Point, button = "MouseLeft"): Promise<void> {
    await userEvent.pointer({ target: canvas!, coords: onCanvas(point), keys: `[${button}>]` });
  }

  async function release(button = "MouseLeft"): Promise<void> {
    await userEvent.pointer(`[/${button}]`);
  }

  async function click(point: Point, button = "MouseLeft"): Promise<void> {
    await press(point, button);
    await release(button);
  }

  /**
   * A right-click, sent as one press and release: the menu it opens covers the
   * spot, so the pointer could not be brought back there for a separate release.
   */
  async function rightClick(point: Point): Promise<void> {
    await userEvent.click(canvas!, { button: "right", position: onCanvas(point) });
  }

  /** Press at `from`, move through the midpoint to `to`, release. */
  async function drag(from: Point, to: Point): Promise<void> {
    await press(from);
    await moveTo({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    await moveTo(to);
    await release();
  }

  return {
    element,
    canvas,
    outside,
    store,
    editorStore,
    messages,
    onCanvas,
    sceneNode,
    moveTo,
    press,
    release,
    click,
    rightClick,
    destroy: () => view.destroy(),
    drag,
    state: () => editorStore.getState(),
    selected: () => [...editorStore.getState().selection.nodes].sort(),
    position: (path: Path) => editorStore.getState().layout[path],
    viewNow: () => editorStore.getScene().view,
    body: (path: Path) => centreOf(sceneNode(path).box),
    /** The colour of the canvas's pixel at a network point, as `[r, g, b, a]`. */
    pixel: (point: Point) => {
      const at = onCanvas(point);
      const ratio = canvas.width / canvas.clientWidth;
      return Array.from(canvas.getContext("2d")!.getImageData(Math.round(at.x * ratio), Math.round(at.y * ratio), 1, 1).data);
    },
    palette: () => element.querySelector<HTMLElement>(".ln-colour-palette"),
    tabMenu: () => element.querySelector<HTMLElement>(".ln-tab-menu"),
    tabSearch: () => element.querySelector<HTMLInputElement>(".ln-tab-menu input[type=text]"),
    nodeMenu: () => element.querySelector<HTMLElement>(".ln-context-menu"),
    crumbs: () => Array.from(element.querySelectorAll<HTMLButtonElement>(".ln-path-bar button[data-network]")),
    toast: () => element.querySelector<HTMLElement>(".ln-toast"),
  };
}

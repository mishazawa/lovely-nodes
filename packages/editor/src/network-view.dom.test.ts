import { createRegistry, type Graph } from "@lovely-nodes/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { MIN_TEXT_SCALE, iconRect } from "./draw-look.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import type { NodeTool } from "./node-tool.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { MOD, centreOf, mountTestView, unmountTestViews } from "./test/network-view-dom.js";
import { subnet, subnetTypes } from "./test/subnet-fixtures.js";

beforeAll(async () => {
  await page.viewport(1000, 700);
});

afterEach(unmountTestViews);

/**
 * A source above a filter it does not feed, another filter to the right, and a
 * subnet holding one node. Each network has its display node, as every graph
 * made through commands does.
 */
function sceneGraph(): Graph {
  return graphOf({
    "/src": node("source"),
    "/flt": node("filter"),
    "/far": node("filter", { display: true }),
    "/grade": subnet(),
    "/grade/inner": node("source", { display: true }),
  });
}

const sceneLayout: Layout = {
  "/src": { x: 100, y: 100 },
  "/flt": { x: 100, y: 220 },
  "/far": { x: 400, y: 100 },
  "/grade": { x: 400, y: 300 },
  "/grade/inner": { x: 0, y: 0 },
};

/** Empty space of the root network, away from every node. */
const EMPTY: Point = { x: 650, y: 420 };

/** A node tool: a source wired into a filter, the filter 100 px below. */
const chainTool: NodeTool = {
  name: "chain",
  label: "Source Chain",
  description: "A source and a filter, wired.",
  fragment: {
    graph: graphOf({ "/src": node("source"), "/f1": node("filter") }, [wire("/src", "/f1")]),
    positions: { "/src": { x: 0, y: 0 }, "/f1": { x: 0, y: 100 } },
  },
};

function mount() {
  return mountTestView(sceneGraph(), sceneLayout);
}

describe("network view: mounting", () => {
  it("fills its element with a path bar and a canvas sized to the room left", async () => {
    const view = mount();
    expect(view.element.classList.contains("ln-network")).toBe(true);
    expect(view.element.tabIndex).toBe(0);
    await expect.poll(() => view.canvas.width).toBeGreaterThan(0);
    const bar = view.element.querySelector(".ln-path-bar");
    expect(bar).not.toBeNull();
    const rect = view.canvas.getBoundingClientRect();
    expect(rect.width).toBe(800);
    expect(rect.top).toBeGreaterThan(0);
    expect(rect.bottom).toBe(500);
    expect(view.crumbs().map((crumb) => crumb.dataset["network"])).toEqual(["/"]);
    expect(view.toast()?.hidden).toBe(true);
  });

  it("takes its listeners and elements away on destroy", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    expect(view.selected()).toEqual(["/src"]);
    view.destroy();
    expect(view.element.querySelector("canvas")).toBeNull();
    expect(view.element.querySelector(".ln-path-bar")).toBeNull();
    // Keys no longer reach the editor store.
    await userEvent.keyboard("{Delete}");
    expect(view.store.getGraph().nodes["/src"]).toBeDefined();
  });
});

describe("network view: selecting", () => {
  it("selects the clicked node and focuses the view; a click on empty space deselects", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    expect(view.selected()).toEqual(["/src"]);
    expect(document.activeElement).toBe(view.element);
    expect(view.editorStore.getGesture()).toBeNull();
    await view.click(EMPTY);
    expect(view.selected()).toEqual([]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("adds to the selection with Shift held", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    await userEvent.keyboard("{Shift>}");
    await view.click(view.body("/far"));
    await userEvent.keyboard("{/Shift}");
    expect(view.selected()).toEqual(["/far", "/src"]);
  });

  it("selects the nodes a box dragged over empty space covers", async () => {
    const view = mount();
    await view.press({ x: 60, y: 60 });
    await view.moveTo({ x: 200, y: 200 });
    expect(view.editorStore.getGesture()).not.toBeNull();
    expect(view.editorStore.getScene().box).not.toBeNull();
    await view.moveTo({ x: 300, y: 290 });
    await view.release();
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.editorStore.getScene().box).toBeNull();
    expect(view.selected()).toEqual(["/flt", "/src"]);
  });

  it("selects every node of the network on Mod+A, with the pointer over the view", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard(`{${MOD}>}a{/${MOD}}`);
    expect(view.selected()).toEqual(["/far", "/flt", "/grade", "/src"]);
  });
});

describe("network view: dragging nodes", () => {
  it("moves a node with the pointer, as one undo entry that Mod+Z takes back", async () => {
    const view = mount();
    const from = view.body("/src");
    await view.drag(from, { x: from.x + 120, y: from.y + 40 });
    expect(view.position("/src")).toEqual({ x: 220, y: 140 });
    expect(view.editorStore.canUndo()).toBe(true);
    await userEvent.keyboard(`{${MOD}>}z{/${MOD}}`);
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    expect(view.editorStore.canUndo()).toBe(false);
    await userEvent.keyboard(`{${MOD}>}{Shift>}z{/Shift}{/${MOD}}`);
    expect(view.position("/src")).toEqual({ x: 220, y: 140 });
  });

  it("follows the pointer past the canvas edge while the button is held", async () => {
    const view = mount();
    const from = view.body("/far");
    await view.press(from);
    await view.moveTo({ x: from.x + 60, y: from.y });
    // Over the input outside the view: the canvas has the pointer captured.
    await userEvent.pointer({ target: view.outside });
    expect(view.editorStore.getGesture()).not.toBeNull();
    const dragged = view.position("/far");
    expect(dragged?.x).toBeGreaterThan(700);
    await view.release();
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.position("/far")).toEqual(dragged);
  });

  it("puts the node back on Esc mid-drag, records nothing, and ignores the release", async () => {
    const view = mount();
    const from = view.body("/src");
    await view.press(from);
    await view.moveTo({ x: from.x + 80, y: from.y + 80 });
    expect(view.position("/src")).toEqual({ x: 180, y: 180 });
    await userEvent.keyboard("{Escape}");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    await view.moveTo({ x: from.x + 160, y: from.y + 80 });
    await view.release();
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    expect(view.editorStore.canUndo()).toBe(false);
  });
});

describe("network view: dropping a node onto a node parm's field (ADR 0038)", () => {
  it("cancels the drag and sends the field the node's path, leaving no undo entry", async () => {
    const view = mount();
    const target = document.createElement("div");
    target.dataset["nodeDrop"] = "block";
    target.style.cssText = "position: fixed; left: 820px; top: 80px; width: 120px; height: 24px;";
    document.body.append(target);
    const dropped: unknown[] = [];
    target.addEventListener("ln-node-drop", (event) => dropped.push((event as CustomEvent).detail));
    try {
      const from = view.body("/src");
      await view.press(from);
      await view.moveTo({ x: from.x + 60, y: from.y });
      await userEvent.pointer({ target });
      await view.release();
      expect(dropped).toEqual([{ path: "/src" }]);
      expect(view.editorStore.getGesture()).toBeNull();
      expect(view.position("/src")).toEqual({ x: 100, y: 100 });
      expect(view.editorStore.canUndo()).toBe(false);
    } finally {
      target.remove();
    }
  });
});

describe("network view: wires, flags and keys", () => {
  it("wires an output to an input by dragging from one dot to the other", async () => {
    const view = mount();
    const output = view.sceneNode("/src").outputs[0];
    const input = view.sceneNode("/flt").inputs[0];
    if (output === undefined || input === undefined) throw new Error("fixture");
    await view.press(output);
    await view.moveTo({ x: output.x + 30, y: (output.y + input.y) / 2 });
    expect(view.editorStore.getScene().draft).not.toBeNull();
    expect(view.store.getGraph().wires).toEqual([]);
    await view.moveTo(input);
    await view.release();
    expect(view.editorStore.getScene().draft).toBeNull();
    expect(view.store.getGraph().wires).toEqual([wire("/src", "/flt")]);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph().wires).toEqual([]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("opens the Tab menu where a wire is let go of over empty space, and wires the pick from its output", async () => {
    const view = mount();
    const output = view.sceneNode("/src").outputs[0];
    if (output === undefined) throw new Error("fixture");
    await view.drag(output, { x: 300, y: 400 });
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.store.getGraph().wires).toEqual([]);
    const menu = view.element.querySelector<HTMLElement>(".ln-tab-menu");
    expect(menu).not.toBeNull();
    expect(document.activeElement).toBe(menu?.querySelector("input[type=text]"));
    expect(view.editorStore.getScene().draft).not.toBeNull();
    await userEvent.keyboard("filter{Enter}");
    const wires = view.store.getGraph().wires;
    expect(wires).toHaveLength(1);
    expect(wires[0]?.from).toEqual({ node: "/src", output: 0 });
    expect(view.store.getGraph().nodes[wires[0]?.to.node ?? ""]?.type).toBe("test::filter::v1");
    expect(view.editorStore.getScene().draft).toBeNull();
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
  });

  it("Esc closes the Tab menu of a wire let go of over empty space, making nothing", async () => {
    const view = mount();
    const output = view.sceneNode("/src").outputs[0];
    if (output === undefined) throw new Error("fixture");
    await view.drag(output, { x: 300, y: 400 });
    await userEvent.keyboard("{Escape}");
    expect(view.state().overlay).toBeNull();
    expect(view.editorStore.getScene().draft).toBeNull();
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("Tab while dragging a wire ends the drag and opens the Tab menu at its end, wiring the pick from its output", async () => {
    const view = mount();
    const output = view.sceneNode("/src").outputs[0];
    if (output === undefined) throw new Error("fixture");
    await view.press(output);
    await view.moveTo({ x: 300, y: 400 });
    await userEvent.keyboard("{Tab}");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.state().overlay).toEqual({ type: "tab-menu", at: { x: 300, y: 400 }, from: { node: "/src", output: 0 } });
    await view.release();
    expect(view.element.querySelector(".ln-tab-menu")).not.toBeNull();
    await userEvent.keyboard("filter{Enter}");
    const wires = view.store.getGraph().wires;
    expect(wires).toHaveLength(1);
    expect(wires[0]?.from).toEqual({ node: "/src", output: 0 });
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
  });

  it("toggles a flag on a click of its strip, without selecting or starting a drag", async () => {
    const view = mount();
    await view.click(centreOf(view.sceneNode("/flt").bypassFlag));
    expect(view.store.getGraph().nodes["/flt"]?.flags.bypass).toBe(true);
    expect(view.editorStore.getGesture()).toBeNull();
    await view.click(centreOf(view.sceneNode("/flt").displayFlag));
    expect(view.store.getGraph().nodes["/flt"]?.flags.display).toBe(true);
    await view.click(centreOf(view.sceneNode("/flt").bypassFlag));
    expect(view.store.getGraph().nodes["/flt"]?.flags.bypass).not.toBe(true);
    await view.click(centreOf(view.sceneNode("/flt").templateFlag));
    await view.click(centreOf(view.sceneNode("/flt").lockFlag));
    expect(view.store.getGraph().nodes["/flt"]?.flags).toEqual({ display: true, template: true, lock: true });
  });

  it("deletes the selection on Delete", async () => {
    const view = mount();
    await view.click(view.body("/far"));
    await userEvent.keyboard("{Delete}");
    expect(view.store.getGraph().nodes["/far"]).toBeUndefined();
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph().nodes["/far"]).toBeDefined();
  });

  it("leaves keys typed in a field outside the view alone", async () => {
    const view = mount();
    await view.click(view.body("/far"));
    await userEvent.click(view.outside);
    expect(document.activeElement).toBe(view.outside);
    await userEvent.keyboard("u{Delete}{Backspace}");
    expect(view.store.getGraph().nodes["/far"]).toBeDefined();
    expect(view.selected()).toEqual(["/far"]);
  });

  it("runs no key when the view is neither focused nor under the pointer", async () => {
    const view = mount();
    await view.click(view.body("/far"));
    await userEvent.click(view.outside);
    view.outside.blur();
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard("{Delete}");
    expect(view.store.getGraph().nodes["/far"]).toBeDefined();
  });
});

describe("network view: pan and zoom", () => {
  it("zooms in and out on the wheel, changing nothing in the graph", async () => {
    const view = mount();
    await userEvent.wheel(view.canvas, { delta: { y: -200 } });
    expect(view.viewNow().scale).toBeGreaterThan(1);
    await userEvent.wheel(view.canvas, { delta: { y: 500 } });
    expect(view.viewNow().scale).toBeLessThan(1);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("keeps the point under the pointer in place while zooming", async () => {
    const view = mount();
    // The wheel is sent at the middle of the canvas.
    const rect = view.canvas.getBoundingClientRect();
    const middle = { x: rect.width / 2, y: rect.height / 2 };
    await userEvent.wheel(view.canvas, { delta: { y: -300 } });
    const now = view.viewNow();
    expect(now.scale).toBeGreaterThan(1);
    // screen = network * scale + offset, and the network point that was under the middle still is.
    expect(middle.x * now.scale + now.x).toBeCloseTo(middle.x, 0);
    expect(middle.y * now.scale + now.y).toBeCloseTo(middle.y, 0);
  });

  it("pans with the middle button, moving no node and selecting nothing", async () => {
    const view = mount();
    await view.press(view.body("/src"), "MouseMiddle");
    expect(view.element.classList.contains("ln-panning")).toBe(true);
    await userEvent.pointer({ target: view.canvas, coords: { x: 275, y: 155 } });
    await view.release("MouseMiddle");
    expect(view.element.classList.contains("ln-panning")).toBe(false);
    expect(view.viewNow()).toMatchObject({ x: 100, y: 40, scale: 1 });
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    expect(view.selected()).toEqual([]);
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("pans with Space held and the primary button", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Space>}");
    expect(view.element.classList.contains("ln-pan-ready")).toBe(true);
    await view.press(view.body("/src"));
    await userEvent.pointer({ target: view.canvas, coords: { x: 145, y: 215 } });
    await view.release();
    await userEvent.keyboard("{/Space}");
    expect(view.element.classList.contains("ln-pan-ready")).toBe(false);
    expect(view.viewNow()).toMatchObject({ x: -30, y: 100, scale: 1 });
    expect(view.position("/src")).toEqual({ x: 100, y: 100 });
    expect(view.selected()).toEqual([]);
  });
});

describe("network view: networks", () => {
  it("enters a subnet on a double-click, and the path bar leads back", async () => {
    const view = mount();
    const at = view.body("/grade");
    await view.click(at);
    await view.click(at);
    expect(view.state().navigation.network).toBe("/grade");
    expect(view.editorStore.getGesture()).toBeNull();
    expect(view.crumbs().map((crumb) => crumb.dataset["network"])).toEqual(["/", "/grade"]);
    expect(view.editorStore.getScene().nodes.map((shown) => shown.path)).toEqual(["/grade/inner"]);
    const root = view.crumbs()[0];
    if (root === undefined) throw new Error("no root crumb");
    await userEvent.click(root);
    expect(view.state().navigation.network).toBe("/");
    // The root's view is the one left behind, not a new framing.
    expect(view.viewNow()).toMatchObject({ x: 0, y: 0, scale: 1 });
    // A press on the path bar does not take the focus from the view.
    expect(document.activeElement).toBe(view.element);
  });

  it("does not take two clicks on different nodes for a double-click", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    await view.click(view.body("/grade"));
    expect(view.state().navigation.network).toBe("/");
    expect(view.selected()).toEqual(["/grade"]);
  });

  it("enters the current subnet on I and goes up on U and on the ↑ button", async () => {
    const view = mount();
    await view.click(view.body("/grade"));
    await userEvent.keyboard("i");
    expect(view.state().navigation.network).toBe("/grade");
    await userEvent.keyboard("u");
    expect(view.state().navigation.network).toBe("/");
    await userEvent.keyboard("i");
    const up = view.element.querySelector<HTMLButtonElement>(".ln-path-bar .ln-up");
    if (up === null) throw new Error("no up button");
    expect(up.disabled).toBe(false);
    await userEvent.click(up);
    expect(view.state().navigation.network).toBe("/");
    expect(view.element.querySelector<HTMLButtonElement>(".ln-path-bar .ln-up")?.disabled).toBe(true);
  });
});

describe("network view: the node menu", () => {
  it("opens on a right-click of a node, takes the focus, and gives it back on Esc", async () => {
    const view = mount();
    await view.rightClick(view.body("/flt"));
    const menu = view.nodeMenu();
    expect(menu).not.toBeNull();
    expect(view.state().overlay).toMatchObject({ type: "node-menu", path: "/flt" });
    expect(document.activeElement).toBe(menu);
    await userEvent.keyboard("{Escape}");
    expect(view.nodeMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
  });

  it("runs the picked item and closes", async () => {
    const view = mount();
    await view.rightClick(view.body("/flt"));
    const items = Array.from(view.element.querySelectorAll<HTMLElement>(".ln-context-item"));
    const bypass = items.find((item) => item.querySelector(".ln-context-label")?.textContent === "Bypass");
    if (bypass === undefined) throw new Error("no Bypass item");
    expect(bypass.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(bypass);
    expect(view.nodeMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(view.store.getGraph().nodes["/flt"]?.flags.bypass).toBe(true);
    expect(document.activeElement).toBe(view.element);
  });

  it("picks with the arrows and Enter, its keys staying out of the keymap", async () => {
    const view = mount();
    await view.click(view.body("/far"));
    await view.rightClick(view.body("/flt"));
    await userEvent.keyboard("{ArrowDown}");
    const highlighted = view.element.querySelector<HTMLElement>(".ln-context-item.ln-highlight");
    expect(highlighted).not.toBeNull();
    // Delete in the menu is not the view's Delete.
    await userEvent.keyboard("{Delete}");
    expect(view.store.getGraph().nodes["/flt"]).toBeDefined();
    expect(view.nodeMenu()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
  });

  it("closes on a press elsewhere on the canvas", async () => {
    const view = mount();
    await view.rightClick(view.body("/flt"));
    expect(view.nodeMenu()).not.toBeNull();
    await view.click(EMPTY);
    expect(view.nodeMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
  });
});

describe("network view: the Tab menu", () => {
  it("opens on Tab at the pointer, with the search focused", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    expect(view.state().overlay).toEqual({ type: "tab-menu", at: EMPTY });
    const menu = view.tabMenu();
    if (menu === null) throw new Error("no Tab menu");
    expect(document.activeElement).toBe(view.tabSearch());
    // It opens at the pointer, pulled back inside the view where it would stick out.
    const menuRect = menu.getBoundingClientRect();
    expect(menuRect.right).toBeLessThanOrEqual(800);
    expect(menuRect.right).toBeGreaterThan(EMPTY.x);
    expect(menuRect.bottom).toBeLessThanOrEqual(500);
  });

  it("opens in the middle of the view when the pointer is elsewhere and the view has the focus", async () => {
    const view = mount();
    await view.click(EMPTY);
    await userEvent.pointer({ target: view.outside });
    await userEvent.keyboard("{Tab}");
    const rect = view.canvas.getBoundingClientRect();
    expect(view.state().overlay).toEqual({ type: "tab-menu", at: { x: rect.width / 2, y: rect.height / 2 } });
    await userEvent.keyboard("{Escape}");
  });

  it("creates the typed node at the spot on Enter, as one undo entry, and gives the focus back", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("merge{Enter}");
    expect(view.tabMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
    const created = Object.keys(view.store.getGraph().nodes).filter((path) => !(path in sceneGraph().nodes));
    expect(created).toHaveLength(1);
    const path = created[0];
    if (path === undefined) throw new Error("nothing created");
    expect(view.store.getGraph().nodes[path]?.type).toBe("test::merge::v1");
    // The new node is centred on the spot the menu opened at.
    const box = view.sceneNode(path).box;
    expect(Math.abs(centreOf(box).x - EMPTY.x)).toBeLessThanOrEqual(box.width / 2);
    expect(Math.abs(centreOf(box).y - EMPTY.y)).toBeLessThanOrEqual(box.height);
    expect(view.selected()).toEqual([path]);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("wires the picked node to the selected one", async () => {
    const view = mount();
    await view.click(view.body("/src"));
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    // The selection narrows the list to types taking the source's output.
    expect(view.element.querySelector(".ln-tab-filter")).not.toBeNull();
    await userEvent.keyboard("filter{Enter}");
    const wires = view.store.getGraph().wires;
    expect(wires).toHaveLength(1);
    expect(wires[0]?.from).toEqual({ node: "/src", output: 0 });
    expect(view.store.getGraph().nodes[wires[0]?.to.node ?? ""]?.type).toBe("test::filter::v1");
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
  });

  it("creates the clicked type", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    const row = Array.from(view.element.querySelectorAll<HTMLElement>(".ln-tab-item")).find((item) => item.title === "test::audio::v1");
    if (row === undefined) throw new Error("no audio row");
    await userEvent.click(row);
    expect(view.tabMenu()).toBeNull();
    expect(Object.values(view.store.getGraph().nodes).filter((created) => created.type === "test::audio::v1")).toHaveLength(1);
    expect(document.activeElement).toBe(view.element);
  });

  it("keeps the keys typed in the search from the keymap", async () => {
    const view = mount();
    await view.click(view.body("/grade"));
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    // I enters the selected subnet, U goes up, Delete and Backspace delete: none of them here.
    await userEvent.keyboard("iu{Delete}{Backspace}");
    expect(view.tabSearch()?.value).toBe("i");
    expect(view.state().navigation.network).toBe("/");
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.tabMenu()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
  });

  it("closes on Esc and on Tab, creating nothing and giving the focus back", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("fil{Escape}");
    expect(view.tabMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
    await userEvent.keyboard("{Tab}");
    // Opened again, the search starts empty.
    expect(view.tabSearch()?.value).toBe("");
    await userEvent.keyboard("{Tab}");
    expect(view.tabMenu()).toBeNull();
    expect(document.activeElement).toBe(view.element);
    expect(view.store.getGraph()).toEqual(sceneGraph());
  });

  it("closes on a press on the canvas, which is then a press like any other", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    expect(view.tabMenu()).not.toBeNull();
    await view.click(view.body("/src"));
    expect(view.tabMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(view.selected()).toEqual(["/src"]);
  });

  it("lists a node tool and pastes its fragment at the spot on a pick, selected, as one undo entry (ADR 0030)", async () => {
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [chainTool]);
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("source ch");
    const row = view.element.querySelector<HTMLElement>(".ln-tab-item.ln-tab-tool");
    expect(row?.textContent).toBe("Source Chainchain");
    await userEvent.keyboard("{Enter}");
    expect(view.tabMenu()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(document.activeElement).toBe(view.element);
    // `src` is taken, so the pasted source is `src1`; the wire follows it.
    expect(view.selected()).toEqual(["/f1", "/src1"]);
    expect(view.store.getGraph().wires).toContainEqual(wire("/src1", "/f1"));
    // Centred on the spot the menu opened at.
    const top = view.sceneNode("/src1").box;
    const bottom = view.sceneNode("/f1").box;
    expect(Math.abs((top.x + bottom.x + bottom.width) / 2 - EMPTY.x)).toBeLessThanOrEqual(1);
    expect(Math.abs((top.y + bottom.y + bottom.height) / 2 - EMPTY.y)).toBeLessThanOrEqual(1);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.store.getGraph()).toEqual(sceneGraph());
    expect(view.editorStore.canUndo()).toBe(false);
  });

  it("hides node tools while the selection filters the list, and shows them with Show all types", async () => {
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [chainTool]);
    await view.click(view.body("/src"));
    await view.moveTo(EMPTY);
    await userEvent.keyboard("{Tab}");
    expect(view.element.querySelector(".ln-tab-tool")).toBeNull();
    const showAll = view.element.querySelector<HTMLInputElement>(".ln-tab-filter input");
    if (showAll === null) throw new Error("no Show all types box");
    await userEvent.click(showAll);
    expect(view.element.querySelector(".ln-tab-tool")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
  });

  it("opens on a right-click of empty space", async () => {
    const view = mount();
    await view.rightClick(EMPTY);
    expect(view.state().overlay).toEqual({ type: "tab-menu", at: EMPTY });
    expect(document.activeElement).toBe(view.tabSearch());
    await userEvent.keyboard("{Escape}");
  });
});

describe("network view: node shapes (ADR 0034)", () => {
  /** Just inside a box's top-left corner: inside a rectangle (its flag strip), outside a hexagon. */
  function cornerPoint(box: { x: number; y: number }): Point {
    return { x: box.x + 3, y: box.y + 2 };
  }

  /** Clear network just left of a box. */
  function besidePoint(box: { x: number; y: number }): Point {
    return { x: box.x - 6, y: box.y + 2 };
  }

  it("Shift+Z opens the shape palette at the pointer; a click shapes the selected nodes in one undo step, drawn cut to the outline", async () => {
    const view = mount();
    await view.click(view.body("/flt"));
    await view.moveTo(EMPTY);
    const box = view.sceneNode("/flt").box;
    const background = view.pixel(besidePoint(box));
    expect(view.pixel(cornerPoint(box))).not.toEqual(background);
    await userEvent.keyboard("{Shift>}Z{/Shift}");
    const palette = view.palette();
    if (palette === null) throw new Error("no palette");
    expect(view.state().overlay).toEqual({ type: "shape-palette", at: EMPTY });
    expect(palette.getAttribute("aria-label")).toBe("Node shape");
    expect(Array.from(palette.querySelectorAll<HTMLElement>(".ln-palette-swatch")).map((cell) => cell.dataset["value"])).toEqual([
      "rectangle",
      "pill",
      "hexagon",
      "funnel-down",
      "arrow-down",
    ]);
    expect(palette.querySelectorAll(".ln-palette-swatch svg path")).toHaveLength(5);
    const hexagon = palette.querySelector<HTMLElement>('[data-value="hexagon"]');
    if (hexagon === null) throw new Error("no hexagon");
    await userEvent.click(hexagon);
    expect(view.palette()).toBeNull();
    expect(view.state().appearance).toEqual({ "/flt": { shape: "hexagon" } });
    expect(document.activeElement).toBe(view.element);
    expect(view.sceneNode("/flt").box).toEqual(box);
    await expect.poll(() => view.pixel(cornerPoint(box))).toEqual(background);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.state().appearance).toEqual({});
  });

  it("Shape… in the node menu opens the palette; arrows and Enter pick in one row, Default takes the shape away", async () => {
    const view = mount();
    view.editorStore.dispatch({ type: "selection/set", nodes: ["/flt"] });
    view.editorStore.dispatch({ type: "selection/shape", shape: "pill" });
    await view.rightClick(view.body("/flt"));
    const items = Array.from(view.element.querySelectorAll<HTMLElement>(".ln-context-item"));
    const shape = items.find((item) => item.querySelector(".ln-context-label")?.textContent === "Shape…");
    if (shape === undefined) throw new Error("no Shape… item");
    expect(shape.querySelector(".ln-context-key")?.textContent).toBe("Shift+Z");
    await userEvent.click(shape);
    const palette = view.palette();
    if (palette === null) throw new Error("no palette");
    const marked = palette.querySelector<HTMLElement>('[aria-selected="true"]');
    expect(marked?.dataset["value"]).toBe("pill");
    expect(marked?.classList.contains("ln-highlight")).toBe(true);
    await userEvent.keyboard("{ArrowRight}{ArrowDown}{Enter}");
    expect(view.palette()).toBeNull();
    expect(view.state().appearance).toEqual({ "/flt": { shape: "hexagon" } });
    view.editorStore.dispatch({ type: "overlay/shape-palette", at: EMPTY });
    await expect.poll(() => view.palette()).not.toBeNull();
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(view.state().appearance).toEqual({});
  });
});

describe("network view: messages", () => {
  it("shows a refusal as a toast marked as a problem", async () => {
    const view = mount();
    const from = view.body("/src");
    await view.press(from);
    await view.moveTo({ x: from.x + 60, y: from.y + 60 });
    // Delete while the drag runs is refused.
    await userEvent.keyboard("{Delete}");
    await view.release();
    expect(view.store.getGraph().nodes["/src"]).toBeDefined();
    expect(view.messages).toHaveLength(1);
    const toast = view.toast();
    expect(toast?.hidden).toBe(false);
    expect(toast?.textContent).toBe(view.messages[0]);
    expect(toast?.classList.contains("ln-problem")).toBe(true);
  });
});

describe("network view: node colours (ADR 0033)", () => {
  /** A point inside a node's box, clear of its flags, ports, edge and problem mark. */
  function fillPoint(box: { x: number; y: number; width: number; height: number }): Point {
    return { x: box.x + 90, y: box.y + box.height / 2 };
  }

  it("C opens the palette at the pointer; a swatch click colours the selected nodes in one undo step, drawn in the box", async () => {
    const view = mount();
    await view.click(view.body("/flt"));
    await view.moveTo(EMPTY);
    await userEvent.keyboard("c");
    const palette = view.palette();
    if (palette === null) throw new Error("no palette");
    expect(view.state().overlay).toEqual({ type: "colour-palette", at: EMPTY });
    expect(document.activeElement).toBe(palette);
    const swatch = palette.querySelector<HTMLElement>('[data-value="#35587f"]');
    if (swatch === null) throw new Error("no swatch");
    await userEvent.click(swatch);
    expect(view.palette()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(view.state().appearance).toEqual({ "/flt": { colour: "#35587f" } });
    expect(document.activeElement).toBe(view.element);
    await expect.poll(() => view.pixel(fillPoint(view.sceneNode("/flt").box))).toEqual([0x35, 0x58, 0x7f, 255]);
    expect(view.editorStore.undo()).toBe(true);
    expect(view.state().appearance).toEqual({});
  });

  it("Colour… in the node menu opens the palette; arrows and Enter pick, Default takes the colour away", async () => {
    const view = mount();
    view.editorStore.dispatch({ type: "selection/set", nodes: ["/flt"] });
    view.editorStore.dispatch({ type: "selection/colour", colour: "#7a3b3b" });
    await view.rightClick(view.body("/flt"));
    const items = Array.from(view.element.querySelectorAll<HTMLElement>(".ln-context-item"));
    const colour = items.find((item) => item.querySelector(".ln-context-label")?.textContent === "Colour…");
    if (colour === undefined) throw new Error("no Colour… item");
    expect(colour.querySelector(".ln-context-key")?.textContent).toBe("C");
    await userEvent.click(colour);
    const palette = view.palette();
    if (palette === null) throw new Error("no palette");
    // The node's colour is marked and highlighted; up from the first row is Default.
    const marked = palette.querySelector<HTMLElement>('[aria-selected="true"]');
    expect(marked?.dataset["value"]).toBe("#7a3b3b");
    expect(marked?.classList.contains("ln-highlight")).toBe(true);
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(view.palette()).toBeNull();
    expect(view.state().appearance).toEqual({});
  });

  it("closes on Escape without a change, and C with nothing selected opens nothing but a note", async () => {
    const view = mount();
    await view.moveTo(EMPTY);
    await userEvent.keyboard("c");
    expect(view.palette()).toBeNull();
    expect(view.toast()?.hidden).toBe(false);
    await view.click(view.body("/flt"));
    await view.moveTo(EMPTY);
    await userEvent.keyboard("c");
    expect(view.palette()).not.toBeNull();
    await userEvent.keyboard("{ArrowRight}{Escape}");
    expect(view.palette()).toBeNull();
    expect(view.state().overlay).toBeNull();
    expect(view.state().appearance).toEqual({});
  });
});

describe("network view: node type icons (ADR 0032)", () => {
  /** The test types with an icon id on the filter type. */
  const iconTypes = createRegistry(
    Object.values(subnetTypes).map((each) => (each.type === "test::filter::v1" ? { ...each, icon: "funnel" } : each)),
  );

  /** A canvas filled with one colour: a picture that is ready at once. */
  function swatch(colour: string): HTMLCanvasElement {
    const picture = document.createElement("canvas");
    picture.width = 8;
    picture.height = 8;
    const context = picture.getContext("2d")!;
    context.fillStyle = colour;
    context.fillRect(0, 0, 8, 8);
    return picture;
  }

  it("draws the host's picture inside the box of each node whose type names an icon, and none elsewhere", async () => {
    const asked: string[] = [];
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [], {
      types: iconTypes,
      nodeIcon: (id) => {
        asked.push(id);
        return swatch("rgb(255, 0, 0)");
      },
    });
    await expect.poll(() => view.pixel(centreOf(iconRect(view.sceneNode("/flt"))))).toEqual([255, 0, 0, 255]);
    expect(view.pixel(centreOf(iconRect(view.sceneNode("/src"))))).not.toEqual([255, 0, 0, 255]);
    expect(new Set(asked)).toEqual(new Set(["funnel"]));
  });

  it("draws an image still loading once it has loaded", async () => {
    const image = new Image();
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [], { types: iconTypes, nodeIcon: () => image });
    const centre = centreOf(iconRect(view.sceneNode("/flt")));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(view.pixel(centre)).not.toEqual([0, 128, 0, 255]);
    image.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="rgb(0,128,0)"/></svg>')}`;
    await expect.poll(() => view.pixel(centre)).toEqual([0, 128, 0, 255]);
  });

  it("draws no icon while text is left out (zoomed far out)", async () => {
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [], { types: iconTypes, nodeIcon: () => swatch("rgb(255, 0, 0)") });
    view.editorStore.dispatch({ type: "view/zoom", at: { x: 0, y: 0 }, factor: MIN_TEXT_SCALE / 2 });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const icon = iconRect(view.sceneNode("/flt"));
    expect(view.pixel({ x: icon.x + 2, y: icon.y + 2 })).not.toEqual([255, 0, 0, 255]);
  });

  it("shows the picture beside the type's label in the Tab menu, with an empty slot for a type without one", async () => {
    const view = mountTestView(sceneGraph(), sceneLayout, {}, [], { types: iconTypes, nodeIcon: () => swatch("rgb(255, 0, 0)") });
    await view.click(EMPTY);
    await userEvent.keyboard("{Tab}");
    const rows = Array.from(view.tabMenu()?.querySelectorAll<HTMLElement>(".ln-tab-item") ?? []);
    const filter = rows.find((row) => row.textContent?.includes("filter"));
    const source = rows.find((row) => row.textContent?.includes("source"));
    expect(filter?.querySelector(".ln-tab-icon canvas")).not.toBeNull();
    expect(source?.querySelector(".ln-tab-icon")).not.toBeNull();
    expect(source?.querySelector(".ln-tab-icon canvas")).toBeNull();
  });
});

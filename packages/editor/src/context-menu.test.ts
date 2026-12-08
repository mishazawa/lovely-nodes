import { DOT_TYPE, type Graph, type GraphNode, type Path } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { contextMenuItems, contextMenuPress, contextMenuSelection, type ContextMenuItem, type ContextMenuItemId } from "./context-menu.js";
import { describePlanError } from "./describe-plan-error.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import { IDLE } from "./gesture.js";
import { keyAction } from "./key-gestures.js";
import { matchKey, resolveKeymap, type ResolvedKeymap } from "./keymap.js";
import type { Layout } from "./layout.js";
import { pointerDown } from "./pointer-gestures.js";
import { EMPTY_SELECTION, scene, type Scene, type Selection } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, subnet, subnetInput, subnetOutput, subnetTypes as types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

const dot: GraphNode = { type: DOT_TYPE, parms: {}, flags: {} };

/*
 *   /src (0,0)     /sub (300,0), a subnet holding one input and one output
 *      |
 *   /f (0,100)     /dot (300,100)
 *      |
 *   /o (0,200), display
 */
const graph: Graph = graphOf(
  {
    "/src": node("source"),
    "/f": node("filter"),
    "/o": node("filter", { display: true }),
    "/sub": subnet(),
    "/sub/subnet_input1": subnetInput(1),
    "/sub/subnet_output1": subnetOutput(1),
    "/dot": dot,
  },
  [wire("/src", "/f"), wire("/f", "/o"), wire("/sub/subnet_input1", "/sub/subnet_output1")],
);
const layout: Layout = {
  "/src": { x: 0, y: 0 },
  "/f": { x: 0, y: 100 },
  "/o": { x: 0, y: 200 },
  "/sub": { x: 300, y: 0 },
  "/dot": { x: 300, y: 100 },
  "/sub/subnet_input1": { x: 0, y: 0 },
  "/sub/subnet_output1": { x: 0, y: 100 },
};
const mac = resolveKeymap({}, "mac");

function sceneOf(selection: Selection, network: Path = "/"): Scene {
  return scene({ graph, types, layout, view: initialView(network), selection, problems: [] });
}

function body(path: Path): Point {
  const position = layout[path];
  if (position === undefined) throw new Error(`no position for ${path}`);
  return { x: position.x + 60, y: position.y + NODE_HEIGHT / 2 };
}

/** The items a right-click on `path` shows, with the selection it leaves. */
function menuFor(path: Path, before: Selection = EMPTY_SELECTION, keymap: ResolvedKeymap = mac) {
  const selection = contextMenuSelection(before, path);
  return { selection, items: contextMenuItems({ graph, types, layout, path, selection, keymap }) };
}

function item(items: readonly ContextMenuItem[], id: ContextMenuItemId): ContextMenuItem {
  const found = items.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`no ${id} item`);
  return found;
}

describe("contextMenuPress", () => {
  it("opens the node menu on a node's body, flags and ports", () => {
    const current = sceneOf(EMPTY_SELECTION);
    expect(contextMenuPress(current, EMPTY_SELECTION, body("/f"))).toEqual({ kind: "node-menu", path: "/f", selection: selectNode("/f") });
    const bypass = { x: 5, y: 115 };
    expect(contextMenuPress(current, EMPTY_SELECTION, bypass)).toMatchObject({ kind: "node-menu", path: "/f" });
    const output = { x: NODE_WIDTH / 2, y: 100 + NODE_HEIGHT };
    expect(contextMenuPress(current, EMPTY_SELECTION, output)).toMatchObject({ kind: "node-menu", path: "/f" });
  });

  it("opens the Tab menu at the click point on empty space", () => {
    const point = { x: 700, y: 650 };
    const selection = selectNodes(["/src", "/f"]);
    expect(contextMenuPress(sceneOf(selection), selection, point)).toEqual({ kind: "tab-menu", at: point, selection });
  });

  it("drops a selected wire before opening the Tab menu on empty space", () => {
    const point = { x: 700, y: 650 };
    const selection = selectWire({ node: "/f", input: 0 });
    expect(contextMenuPress(sceneOf(selection), selection, point)).toEqual({ kind: "tab-menu", at: point, selection: EMPTY_SELECTION });
  });

  it("does nothing on a wire", () => {
    // The wire /src → /f runs straight down between y 30 and y 100 at x 75.
    expect(contextMenuPress(sceneOf(EMPTY_SELECTION), EMPTY_SELECTION, { x: NODE_WIDTH / 2, y: 65 })).toEqual({ kind: "none" });
  });
});

describe("contextMenuSelection", () => {
  it("makes an unselected node the only selected node", () => {
    expect(contextMenuSelection(selectNodes(["/src", "/o"]), "/f")).toEqual(selectNode("/f"));
  });

  it("keeps the selection on a selected node and makes that node current", () => {
    expect(contextMenuSelection(selectNodes(["/src", "/f", "/o"], "/o"), "/f")).toEqual(selectNodes(["/src", "/f", "/o"], "/f"));
  });
});

describe("contextMenuItems", () => {
  it("lists the node items with their keys", () => {
    const { items } = menuFor("/f");
    expect(items.map((entry) => entry.id)).toEqual(["display", "bypass", "template", "lock", "rename", "colour", "shape", "copy", "cut", "duplicate", "delete", "collapse", "networkBox", "layout"]);
    expect(items.map((entry) => entry.key)).toEqual([null, null, null, null, null, "C", "Shift+Z", "Cmd+C", "Cmd+X", null, "Delete", "Shift+C", "Shift+O", "L"]);
    expect(items.filter((entry) => !entry.enabled).map((entry) => entry.id)).toEqual(["layout"]);
    expect(item(items, "rename").label).toBe("Rename…");
    expect(item(items, "colour")).toMatchObject({ label: "Colour…", group: "node", action: { kind: "key", action: "colour" } });
    expect(item(items, "shape")).toMatchObject({ label: "Shape…", key: "Shift+Z", group: "node", action: { kind: "key", action: "shape" } });
  });

  it("shows the flags' state, and greys Display on the node that holds it", () => {
    const onHolder = menuFor("/o").items;
    expect(item(onHolder, "display")).toMatchObject({ checked: true, enabled: false });
    expect(item(onHolder, "bypass")).toMatchObject({ checked: false, enabled: true });
    expect(item(onHolder, "template")).toMatchObject({ checked: false, enabled: true, label: "Template" });
    expect(item(onHolder, "lock")).toMatchObject({ checked: false, enabled: true, label: "Lock" });
  });

  it("leaves the flags and Shape… out on a dot", () => {
    const { items } = menuFor("/dot");
    expect(items.map((entry) => entry.id)).toEqual(["rename", "colour", "copy", "cut", "duplicate", "delete", "collapse", "networkBox", "layout"]);
  });

  it("offers Layout for two selected nodes or more, run as its key", () => {
    const { items } = menuFor("/f", selectNodes(["/src", "/f"]));
    expect(item(items, "layout")).toMatchObject({ label: "Layout", enabled: true, action: { kind: "key", action: "layout" } });
  });

  it("adds Enter and Extract contents on a subnet; Extract has no key", () => {
    const { items } = menuFor("/sub");
    expect(items.slice(-2).map((entry) => [entry.id, entry.key])).toEqual([
      ["enter", "I"],
      ["extract", null],
    ]);
    expect(item(items, "extract").action).toEqual({ kind: "extract", path: "/sub" });
  });

  it("aims node actions at the clicked node and set actions at the selection", () => {
    const { selection, items } = menuFor("/f", selectNodes(["/src", "/f"]));
    expect(item(items, "bypass").action).toEqual({ kind: "transaction", commands: [{ type: "flag/set", path: "/f", flag: "bypass", value: true }] });
    expect(item(items, "rename").action).toEqual({ kind: "rename", path: "/f" });
    expect(item(items, "delete").action).toEqual({ kind: "key", action: "delete" });
    // The key's transaction for this selection deletes both nodes.
    const deleted = keyAction("delete", selection, graph, "/");
    if (deleted?.kind !== "transaction") throw new Error("expected a transaction");
    const paths = deleted.commands.filter((command) => command.type === "node/delete").map((command) => command.path);
    expect(paths.sort()).toEqual(["/f", "/src"]);
  });

  it("greys Collapse for a selection the planner refuses and says why", () => {
    const selection = selectNode("/sub/subnet_input1");
    const items = contextMenuItems({ graph, types, layout, path: "/sub/subnet_input1", selection, keymap: mac });
    const collapse = item(items, "collapse");
    expect(collapse.enabled).toBe(false);
    expect(collapse.note).toBe(describePlanError({ type: "boundary-node-selected", path: "/sub/subnet_input1" }));
  });

  it("shows the keys of a keymap override, and none for an unbound action", () => {
    const custom = resolveKeymap({ copy: "Ctrl+Alt+K", delete: [] }, "other");
    const { items } = menuFor("/f", EMPTY_SELECTION, custom);
    expect(item(items, "copy").key).toBe("Ctrl+Alt+K");
    expect(item(items, "cut").key).toBe("Ctrl+X");
    expect(item(items, "delete")).toMatchObject({ key: null, enabled: true });
  });

  it("is empty for a node that is gone", () => {
    expect(contextMenuItems({ graph, types, layout, path: "/gone", selection: selectNode("/gone"), keymap: mac })).toEqual([]);
  });
});

describe("running an item matches its key", () => {
  it("binds each keyed item to the action its shown key triggers", () => {
    const { items } = menuFor("/sub");
    for (const entry of items) {
      if (entry.action.kind !== "key" || entry.key === null) continue;
      const parts = entry.key.split("+");
      const key = parts[parts.length - 1] ?? "";
      const press = { key, meta: parts.includes("Cmd"), ctrl: parts.includes("Ctrl"), shift: parts.includes("Shift"), alt: parts.includes("Alt") };
      expect(matchKey(press, mac)).toBe(entry.action.action);
    }
  });

  it("gives the flags the transaction a click on their strip gives", () => {
    const { items } = menuFor("/f");
    const current = sceneOf(EMPTY_SELECTION);
    const context = { graph, scene: current, layout };
    const bypassClick = pointerDown(IDLE, context, { x: 5, y: 115 });
    const displayClick = pointerDown(IDLE, context, { x: NODE_WIDTH - 5, y: 115 });
    expect(item(items, "bypass").action).toEqual({ kind: "transaction", commands: bypassClick.transaction });
    expect(item(items, "display").action).toEqual({ kind: "transaction", commands: displayClick.transaction });
  });

  it("enters the clicked subnet, as I does with it current", () => {
    const { selection } = menuFor("/sub", selectNodes(["/sub", "/f"], "/f"));
    expect(keyAction("enter", selection, graph, "/")).toEqual({ kind: "enter", path: "/sub" });
  });
});

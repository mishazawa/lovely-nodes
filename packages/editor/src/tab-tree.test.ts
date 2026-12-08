import { createRegistry, type NodeType } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { NodeTool } from "./node-tool.js";
import { tabMenuItems } from "./tab-search.js";
import { categoryPath, SUBMENU_OVERLAP, submenuPlacement, tabMenuLevel, type TabMenuRow } from "./tab-tree.js";

function nodeType(name: string, category: string | undefined, accepts: readonly string[] = []): NodeType {
  return {
    type: `test::${name}::v1`,
    ...(category === undefined ? {} : { category }),
    inputs: accepts.length === 0 ? [] : [{ accepts }],
    outputs: [{ type: "video" }],
    parms: [],
  };
}

const types = createRegistry([
  nodeType("hflip", "Video/Transform", ["video"]),
  nodeType("crop", "Video/Transform", ["video"]),
  nodeType("overlay", "video/Composite", ["video"]),
  nodeType("blur", "Video", ["video"]),
  nodeType("sine", "Audio/Generate"),
  nodeType("null", undefined, ["video"]),
  nodeType("switch", " / ", ["video"]),
]);

const forLoop: NodeTool = {
  name: "forloop",
  label: "For Loop",
  category: "Utility",
  fragment: { graph: { nodes: {}, wires: [] }, positions: {} },
};

function names(rows: readonly TabMenuRow[]): string[] {
  return rows.map((row) => (row.kind === "submenu" ? `${row.label} ▸` : row.name));
}

describe("categoryPath", () => {
  it("splits a category into trimmed levels, dropping empty ones", () => {
    expect(categoryPath("Video/Transform")).toEqual(["Video", "Transform"]);
    expect(categoryPath(" /Video// Transform ")).toEqual(["Video", "Transform"]);
    expect(categoryPath(" / ")).toEqual([]);
    expect(categoryPath(undefined)).toEqual([]);
  });
});

describe("tabMenuLevel", () => {
  const all = tabMenuItems(types, "", undefined, [forLoop]);

  it("puts the top level's submenus first, by name, then the items with no category", () => {
    expect(names(tabMenuLevel(types, all, []))).toEqual(["Audio ▸", "Utility ▸", "Video ▸", "null", "switch"]);
  });

  it("lists a submenu's own submenus, then the items filed right in it", () => {
    expect(names(tabMenuLevel(types, all, ["Video"]))).toEqual(["Composite ▸", "Transform ▸", "blur"]);
    expect(names(tabMenuLevel(types, all, ["Video", "Transform"]))).toEqual(["crop", "hflip"]);
    expect(names(tabMenuLevel(types, all, ["Utility"]))).toEqual(["forloop"]);
  });

  it("treats levels differing only in case as one submenu", () => {
    const video = tabMenuLevel(types, all, []).find((row) => row.kind === "submenu" && row.label === "Video");
    expect(video).toEqual({ kind: "submenu", label: "Video", path: ["Video"] });
    expect(names(tabMenuLevel(types, all, ["VIDEO", "composite"]))).toEqual(["overlay"]);
  });

  it("hides a submenu the port filter has emptied", () => {
    const videoOnly = tabMenuItems(types, "", { outputType: "video", showAll: false });
    expect(names(tabMenuLevel(types, videoOnly, []))).toEqual(["Video ▸", "null", "switch"]);
  });

  it("is empty under a path nothing is filed at", () => {
    expect(tabMenuLevel(types, all, ["Nowhere"])).toEqual([]);
  });
});

describe("submenuPlacement", () => {
  const bounds = { width: 800, height: 400 };
  const parent = { x: 100, y: 50, width: 230 };

  it("opens to the right, overlapping the parent a little, level with the row", () => {
    expect(submenuPlacement({ parent, rowTop: 80, width: 230, height: 120, bounds, side: "right" })).toEqual({
      x: 100 + 230 - SUBMENU_OVERLAP,
      y: 80,
      side: "right",
    });
  });

  it("opens to the left where the right side has no room, and deeper panels keep going left", () => {
    const nearEdge = { x: 500, y: 50, width: 230 };
    expect(submenuPlacement({ parent: nearEdge, rowTop: 80, width: 230, height: 120, bounds, side: "right" })).toEqual({
      x: 500 - 230 + SUBMENU_OVERLAP,
      y: 80,
      side: "left",
    });
    expect(submenuPlacement({ parent, rowTop: 80, width: 230, height: 120, bounds, side: "left" }).side).toBe("right");
    expect(submenuPlacement({ parent: { x: 300, y: 0, width: 230 }, rowTop: 0, width: 230, height: 50, bounds, side: "left" })).toMatchObject({
      x: 300 - 230 + SUBMENU_OVERLAP,
      side: "left",
    });
  });

  it("is pulled up to stay inside the container, never above its top", () => {
    expect(submenuPlacement({ parent, rowTop: 350, width: 230, height: 120, bounds, side: "right" }).y).toBe(280);
    expect(submenuPlacement({ parent, rowTop: 350, width: 230, height: 600, bounds, side: "right" }).y).toBe(0);
  });
});

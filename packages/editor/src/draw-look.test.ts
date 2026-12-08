import { validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { SceneBox, SceneNote } from "./boxes-notes-scene.js";
import {
  MIN_TEXT_SCALE,
  bodyLook,
  boxLabel,
  collapseMark,
  iconRect,
  ICON_SIZE,
  lookKey,
  nameAt,
  nameRect,
  sideNoteAt,
  noteText,
  problemColour,
  problemMark,
  resizeMark,
  showsText,
  wireLook,
} from "./draw-look.js";
import { FLAG_SIDE_WIDTH, NODE_WIDTH } from "./geometry.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type Scene, type SceneNode, type SceneWire } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

const chain = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);
const chainLayout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 } };

function sceneOf(graph: Graph, layout: Layout): Scene {
  return scene({ graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(graph, types) });
}

function nodeAt(result: Scene, path: string): SceneNode {
  const found = result.nodes.find((each) => each.path === path);
  if (found === undefined) throw new Error(`no node ${path}`);
  return found;
}

const plainNode = nodeAt(sceneOf(chain, chainLayout), "/f");

describe("bodyLook", () => {
  it("draws a plain node in the node colour with a thin edge, lighter under the pointer", () => {
    expect(bodyLook(plainNode, false, false)).toEqual({ fill: "node", edge: "nodeEdge", edgeWidth: 1, tint: null, lighten: false });
    expect(bodyLook(plainNode, false, true).fill).toBe("nodeHover");
  });

  it("edges a selected node light grey, the current one thicker in the accent, over a problem", () => {
    const selected: SceneNode = { ...plainNode, selected: true, problems: [{ type: "empty-input", path: "/f", input: 0 }] };
    expect(bodyLook(selected, false, false)).toEqual({ fill: "node", edge: "selected", edgeWidth: 2, tint: null, lighten: false });
    expect(bodyLook({ ...selected, current: true }, false, false)).toEqual({ fill: "node", edge: "accent", edgeWidth: 3.5, tint: null, lighten: false });
  });

  it("edges a node in the problem colour for an error, in the warning colour when all its problems are warnings", () => {
    const warning = { type: "adapter", path: "/f", severity: "warning", message: "slow cook" } as const;
    const error = { type: "adapter", path: "/f", severity: "error", message: "cook failed" } as const;
    expect(problemColour(plainNode)).toBeNull();
    expect(problemColour({ ...plainNode, problems: [warning] })).toBe("warning");
    expect(problemColour({ ...plainNode, problems: [warning, error] })).toBe("problem");
    expect(problemColour({ ...plainNode, problems: [warning, { type: "empty-input", path: "/f", input: 0 }] })).toBe("problem");
    expect(bodyLook({ ...plainNode, problems: [warning] }, false, false)).toEqual({ fill: "node", edge: "warning", edgeWidth: 2, tint: null, lighten: false });
    expect(bodyLook({ ...plainNode, problems: [error] }, false, false)).toEqual({ fill: "node", edge: "problem", edgeWidth: 2, tint: null, lighten: false });
  });

  it("fills by role and bypass over hover, and a visited node over all", () => {
    expect(bodyLook({ ...plainNode, role: "subnet" }, false, true)).toEqual({ fill: "subnet", edge: "subnetEdge", edgeWidth: 1.5, tint: null, lighten: false });
    expect(bodyLook({ ...plainNode, role: "subnet-output", bypass: true }, false, false).fill).toBe("nodeBypassed");
    expect(bodyLook({ ...plainNode, bypass: true }, true, true)).toEqual({ fill: "visited", edge: "accent", edgeWidth: 2, tint: null, lighten: false });
  });

  it("tints a coloured node in its colour, lightened under the pointer; bypass and a visit keep their fill (ADR 0033)", () => {
    const coloured: SceneNode = { ...plainNode, colour: "#35587f" };
    expect(bodyLook(coloured, false, false)).toMatchObject({ tint: "#35587f", lighten: false, edge: "nodeEdge" });
    expect(bodyLook(coloured, false, true)).toMatchObject({ tint: "#35587f", lighten: true });
    expect(bodyLook({ ...coloured, selected: true }, false, false)).toMatchObject({ tint: "#35587f", edge: "selected" });
    expect(bodyLook({ ...coloured, bypass: true }, false, false)).toMatchObject({ fill: "nodeBypassed", tint: null });
    expect(bodyLook(coloured, true, false)).toMatchObject({ fill: "visited", tint: null });
    expect(lookKey(bodyLook(coloured, false, false))).not.toBe(lookKey(bodyLook({ ...coloured, colour: "#7a3b3b" }, false, false)));
  });
});

describe("wireLook", () => {
  const [plain] = sceneOf(chain, chainLayout).wires as [SceneWire];

  it("strokes a plain wire solid, a selected one wider in the accent, a problem in red", () => {
    expect(wireLook(plain)).toEqual({ colour: "wire", width: 2, dash: [] });
    expect(wireLook({ ...plain, selected: true })).toEqual({ colour: "accent", width: 3, dash: [] });
    expect(wireLook({ ...plain, selected: true, problem: true }).colour).toBe("problem");
  });

  it("marks the drop target thick and a cut wire dashed", () => {
    expect(wireLook({ ...plain, insert: "accepted" })).toEqual({ colour: "accent", width: 5, dash: [] });
    expect(wireLook({ ...plain, insert: "mismatch" }).colour).toBe("problem");
    expect(wireLook({ ...plain, cut: true })).toEqual({ colour: "problem", width: 2, dash: [6, 4] });
  });

  it("gives equal looks equal keys", () => {
    expect(lookKey(wireLook(plain))).toBe(lookKey({ colour: "wire", width: 2, dash: [] }));
    expect(lookKey(wireLook({ ...plain, cut: true }))).not.toBe(lookKey(wireLook(plain)));
    expect(lookKey(bodyLook(plainNode, false, false))).not.toBe(lookKey(bodyLook(plainNode, false, true)));
  });
});

describe("text placement", () => {
  it("leaves text out below the minimum scale", () => {
    expect(showsText(1)).toBe(true);
    expect(showsText(MIN_TEXT_SCALE)).toBe(true);
    expect(showsText(MIN_TEXT_SCALE / 2)).toBe(false);
  });

  it("puts the name beside the box and the problem mark left of the display flag", () => {
    expect(nameAt(plainNode)).toEqual({ x: NODE_WIDTH + 10, y: 100 + 20 });
    expect(sideNoteAt(plainNode).x).toBe(NODE_WIDTH + 10);
    expect(sideNoteAt(plainNode).y).toBeLessThan(nameAt(plainNode).y - 10);
    const rect = nameRect(plainNode);
    expect(rect.x).toBeLessThan(NODE_WIDTH + 10);
    expect(rect.y).toBe(plainNode.box.y);
    expect(rect.width).toBeGreaterThan(0);
    const mark = problemMark(plainNode);
    expect(mark.at.x).toBeLessThan(NODE_WIDTH);
    expect(mark.rect.x).toBeLessThanOrEqual(mark.at.x);
    expect(mark.rect.y).toBeLessThan(mark.at.y);
  });

  it("puts the icon inside the box, left of centre, past the left flags and clear of the problem mark (ADR 0032)", () => {
    const icon = iconRect(plainNode);
    expect(icon.width).toBe(ICON_SIZE);
    expect(icon.height).toBe(ICON_SIZE);
    expect(icon.x).toBeGreaterThanOrEqual(plainNode.box.x + FLAG_SIDE_WIDTH);
    expect(icon.x + icon.width).toBeLessThan(plainNode.box.x + NODE_WIDTH / 2);
    expect(icon.y - plainNode.box.y).toBe(plainNode.box.y + plainNode.box.height - (icon.y + icon.height));
    expect(icon.x + icon.width).toBeLessThan(problemMark(plainNode).rect.x);
  });

  const rect = { x: 10, y: 20, width: 200, height: 100 };
  const box: SceneBox = {
    id: "b",
    rect,
    titleBar: { ...rect, height: 22 },
    title: "",
    colour: "#445",
    collapsed: true,
    selected: false,
    memberCount: 3,
    collapseButton: { x: 14, y: 24, width: 14, height: 14 },
    colourSwatch: { x: 192, y: 24, width: 14, height: 14 },
    resizeHandle: null,
  };

  it("labels a collapsed box with its member count, after the toggle", () => {
    expect(boxLabel(box).text).toBe("box (3)");
    expect(boxLabel({ ...box, title: "inputs", collapsed: false }).text).toBe("inputs");
    expect(boxLabel(box).at.x).toBeGreaterThan(box.collapseButton.x + box.collapseButton.width);
  });

  it("puts a note's lines one under another, clipped between its buttons", () => {
    const note: SceneNote = { ...box, lines: ["one", "two"], resizeHandle: null };
    const layout = noteText(note);
    const [first, second] = layout.lines;
    expect(first?.text).toBe("one");
    expect((second?.at.y ?? 0) - (first?.at.y ?? 0)).toBeGreaterThan(0);
    expect(layout.clip.x).toBe(first?.at.x);
    expect(layout.clip.x + layout.clip.width).toBeLessThanOrEqual(note.colourSwatch.x + note.colourSwatch.width);
  });

  it("points the collapse triangle down while open and right while collapsed, inside its button", () => {
    const at = { x: 0, y: 0, width: 10, height: 10 };
    expect(collapseMark(at, false)).toEqual([{ x: 2, y: 3 }, { x: 8, y: 3 }, { x: 5, y: 8 }]);
    expect(collapseMark(at, true)).toEqual([{ x: 3, y: 2 }, { x: 8, y: 5 }, { x: 3, y: 8 }]);
    expect(resizeMark(at)).toEqual([{ x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
  });
});

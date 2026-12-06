import { validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { boxAroundNodes, createNote, setItemText, toggleCollapsed } from "./box-note-edits.js";
import { BOX_TITLE_HEIGHT, EMPTY_BOXES_AND_NOTES, itemsIn, type BoxesAndNotes } from "./boxes-notes.js";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import { EMPTY_SELECTION, scene, type SceneInput } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/* /src → /f → /g, top to bottom. */
const graph = graphOf(
  { "/src": node("source"), "/f": node("filter"), "/g": node("filter", { display: true }) },
  [wire("/src", "/f"), wire("/f", "/g")],
);
const layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/g": { x: 0, y: 200 } };
const BOX = { type: "box", id: "box1" } as const;

function input(boxes: BoxesAndNotes): SceneInput {
  return { graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(graph, types), boxes };
}

function boxed(paths: readonly string[], collapsed: boolean): BoxesAndNotes {
  const data = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", paths, layout, { x: 0, y: 0 }).data;
  return collapsed ? toggleCollapsed(data, "/", BOX) : data;
}

describe("scene: network boxes and sticky notes", () => {
  it("draws an expanded box under its nodes; a press inside on a node still hits the node", () => {
    const result = scene(input(boxed(["/src", "/f"], false)));
    expect(result.boxes.map((box) => [box.id, box.collapsed, box.memberCount])).toEqual([["box1", false, 2]]);
    expect(result.nodes.map((n) => n.path).sort()).toEqual(["/f", "/g", "/src"]);
    expect(hitTest(result, { x: 60, y: 115 })).toMatchObject({ kind: "node", path: "/f" });
    expect(hitTest(result, { x: -10, y: 60 })).toMatchObject({ kind: "item", item: BOX, part: "body" });
  });

  it("draws a collapsed box as a titled bar: its nodes hidden, wires out of it start at the bar's edge", () => {
    const result = scene(input(boxed(["/src", "/f"], true)));
    const [box] = result.boxes;
    expect(box?.collapsed).toBe(true);
    expect(box?.rect.height).toBe(BOX_TITLE_HEIGHT);
    expect(box?.titleBar).toEqual(box?.rect);
    expect(result.nodes.map((n) => n.path)).toEqual(["/g"]);
    // /src → /f runs inside the box: not drawn. /f → /g leaves from the bar's bottom edge.
    expect(result.wires.map((w) => w.to.node)).toEqual(["/g"]);
    const bar = box?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    expect(result.wires[0]?.start).toEqual({ x: bar.x + bar.width / 2, y: bar.y + BOX_TITLE_HEIGHT });
    expect(result.wires[0]?.end).toEqual({ x: NODE_WIDTH / 2, y: 200 });
    // Only the bar is hit, as its title.
    expect(hitTest(result, { x: bar.x + bar.width / 2, y: bar.y + 10 })).toMatchObject({ kind: "item", part: "title" });
    expect(hitTest(result, { x: 60, y: 115 })).toBeNull();
    expect(result.bounds).toEqual({ x: bar.x, y: bar.y, width: bar.width, height: 200 + NODE_HEIGHT - bar.y });
  });

  it("ends a wire into a hidden node on the bar's top edge", () => {
    const result = scene(input(boxed(["/f"], true)));
    const bar = result.boxes[0]?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    const into = result.wires.find((w) => w.to.node === "/f");
    const out = result.wires.find((w) => w.from.node === "/f");
    expect(into?.start).toEqual({ x: NODE_WIDTH / 2, y: NODE_HEIGHT });
    expect(into?.end).toEqual({ x: bar.x + bar.width / 2, y: bar.y });
    expect(out?.start).toEqual({ x: bar.x + bar.width / 2, y: bar.y + BOX_TITLE_HEIGHT });
  });

  it("hides the notes of a collapsed box and shows only the first line of a collapsed note", () => {
    let data = boxed(["/src", "/f"], false);
    data = createNote(data, "/", { x: 10, y: 40 }).data;
    expect(itemsIn(data, "/").notes["note1"]?.box).toBe("box1");
    expect(scene(input(data)).notes.map((n) => n.id)).toEqual(["note1"]);
    expect(scene(input(toggleCollapsed(data, "/", BOX))).notes).toEqual([]);

    const created = createNote(EMPTY_BOXES_AND_NOTES, "/", { x: 400, y: 0 }).data;
    const loose = setItemText(created, "/", { type: "note", id: "note1" }, "one\ntwo");
    expect(scene(input(loose)).notes[0]?.lines).toEqual(["one", "two"]);
    const folded = toggleCollapsed(loose, "/", { type: "note", id: "note1" });
    expect(scene(input(folded)).notes[0]?.lines).toEqual(["one"]);
    expect(scene(input(folded)).notes[0]?.resizeHandle).toBeNull();
  });

  it("draws only the current network's boxes", () => {
    const data = boxed(["/src"], false);
    expect(scene({ ...input(data), view: initialView("/other") }).boxes).toEqual([]);
  });
});

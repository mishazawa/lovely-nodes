import type { Graph } from "@lovely-nodes/core";
import type { EditorData } from "../editor-section.js";
import { graphOf, node, subnet, subnetInput, wire } from "./fixtures.js";

/** A source wired into a subnet that holds a filter fed by its first input. */
export function sceneGraph(): Graph {
  return graphOf(
    {
      "/src1": node("source"),
      "/sub1": subnet(),
      "/sub1/in1": subnetInput(1),
      "/sub1/f1": node("filter", { display: true }),
    },
    [wire("/src1", "/sub1"), wire("/sub1/in1", "/sub1/f1")],
  );
}

/** Editor data for `sceneGraph()`: positions in both networks, a box and notes in each, views of both. */
export function sceneEditorData(): EditorData {
  return {
    layout: {
      "/src1": { x: 0, y: 0 },
      "/sub1": { x: 0, y: 90 },
      "/sub1/in1": { x: -20.5, y: 0 },
      "/sub1/f1": { x: -20.5, y: 80 },
    },
    boxes: {
      "/": {
        boxes: { box1: { rect: { x: -20, y: -42, width: 190, height: 170 }, title: "Inputs", colour: "#3f6690", collapsed: false } },
        notes: {
          note1: { rect: { x: 220, y: 0, width: 200, height: 100 }, text: "first line\nsecond", colour: "#e9d870", collapsed: false, box: null },
          note2: { rect: { x: 0, y: 20, width: 120, height: 60 }, text: "in the box", colour: "#a9d69c", collapsed: true, box: "box1" },
        },
        members: { "/src1": "box1", "/sub1": "box1" },
      },
      "/sub1": {
        boxes: { box1: { rect: { x: -60, y: -50, width: 230, height: 200 }, title: "Inner", colour: "#8b4545", collapsed: true } },
        notes: {},
        members: { "/sub1/f1": "box1" },
      },
    },
    appearance: { "/src1": { colour: "#35587f" }, "/sub1/f1": { colour: "#7a3b3b", shape: "hexagon" } },
    navigation: {
      network: "/sub1",
      views: { "/": { x: 120, y: -40, scale: 1.25 }, "/sub1": { x: 10, y: 20, scale: 0.5 } },
    },
  };
}

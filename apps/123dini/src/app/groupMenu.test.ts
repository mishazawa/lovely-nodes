import { applyTransaction, emptyGraph, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypeRefOf, nodeTypes } from "../adapter/index.js";
import { cubeFixture, geometryFromArrays } from "../geometry/index.js";
import { groupMenuItems, groupMenuSource } from "./groupMenu.js";

function graphOf(commands: Parameters<typeof applyTransaction>[1]): Graph {
  const result = applyTransaction(emptyGraph(), commands, nodeTypes);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

const wired = (type: string, parms: Record<string, string> = {}): Graph =>
  graphOf([
    { type: "node/create", nodeType: nodeTypeRefOf("box"), parent: "/", name: "box1" },
    { type: "node/create", nodeType: nodeTypeRefOf(type), parent: "/", name: "n1", parms },
    { type: "wire/connect", from: { node: "/box1", output: 0 }, to: { node: "/n1", input: 0 } },
  ]);

describe("groupMenuSource", () => {
  it("is the first input and the classes the Group Type names", () => {
    expect(groupMenuSource(wired("blast"), "/n1", "group")).toEqual({ input: "/box1", classes: ["primitive", "point"] });
    expect(groupMenuSource(wired("blast", { grouptype: "points" }), "/n1", "group")?.classes).toEqual(["point"]);
    expect(groupMenuSource(wired("xform", { grouptype: "edges" }), "/n1", "group")?.classes).toEqual(["edge"]);
    expect(groupMenuSource(wired("polybevel"), "/n1", "group")?.classes).toEqual(["edge"]);
    expect(groupMenuSource(wired("attribwrangle", { class: "vertices" }), "/n1", "group")?.classes).toEqual(["vertex"]);
  });

  it("is undefined for a parm with no group menu, or an unwired input", () => {
    expect(groupMenuSource(wired("blast"), "/n1", "grouptype")).toBeUndefined();
    expect(groupMenuSource(wired("blast"), "/box1", "group")).toBeUndefined();
    const lone = graphOf([{ type: "node/create", nodeType: nodeTypeRefOf("blast"), parent: "/", name: "n1" }]);
    expect(groupMenuSource(lone, "/n1", "group")).toBeUndefined();
  });
});

describe("groupMenuItems", () => {
  const geometry = geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    polygons: [[0, 1, 2]],
    groups: { primitive: { top: [0], all: [0] }, point: { tip: [2] } },
    edgeGroups: { rim: [0, 1] },
  });

  it("lists one class's names, sorted, without a class in the label", () => {
    expect(groupMenuItems(geometry, ["primitive"])).toEqual([{ token: "all" }, { token: "top" }]);
  });

  it("lists several classes, primitives first, each label saying its class", () => {
    expect(groupMenuItems(geometry, ["point", "primitive", "edge"])).toEqual([
      { token: "all", label: "all (primitives)" },
      { token: "top", label: "top (primitives)" },
      { token: "tip", label: "tip (points)" },
      { token: "rim", label: "rim (edges)" },
    ]);
  });

  it("is empty for a geometry with no groups", () => {
    expect(groupMenuItems(cubeFixture(), ["primitive", "point"])).toEqual([]);
  });
});

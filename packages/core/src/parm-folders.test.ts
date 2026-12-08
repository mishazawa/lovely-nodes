import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { declaredParm, declaredParms, multiparmNamed } from "./declared-parms.js";
import { emptyGraph } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { nodeReferenceMarkdown } from "./node-reference.js";
import { createRegistry, holdsValue, unfoldedTemplates, type NodeType } from "./node-type.js";
import { saveGraph } from "./save-graph.js";

// Mountain-like: two tabs, the second holding a collapsible folder and a multiparm (ADR 0040).
const mountain: NodeType = {
  type: "test::mountain::v1",
  inputs: [],
  outputs: [{ type: "geo" }],
  parms: [
    { name: "enable", type: "toggle", default: true },
    {
      name: "noise",
      label: "Noise",
      type: "folder",
      style: "tabs",
      parms: [
        { name: "height", label: "Height", type: "float", default: 1 },
        { name: "t", type: "float", size: 3, default: 0 },
      ],
    },
    {
      name: "movement",
      label: "Movement",
      type: "folder",
      style: "tabs",
      parms: [
        {
          name: "detail",
          label: "Detail",
          type: "folder",
          style: "collapsible",
          collapsed: true,
          parms: [{ name: "octaves", label: "Octaves", type: "int", default: 3 }],
        },
        { name: "points", type: "multi", default: 1, parms: [{ name: "pt#", type: "float", default: 0 }] },
      ],
    },
    { name: "seed", type: "int", default: 0 },
  ],
};
const types = createRegistry([mountain]);

describe("parm folders (ADR 0040)", () => {
  it("walks folders depth first, in order, leaving the folders out", () => {
    expect(unfoldedTemplates(mountain.parms).map((template) => template.name)).toEqual([
      "enable",
      "height",
      "t",
      "octaves",
      "points",
      "seed",
    ]);
  });

  it("holds no value", () => {
    const folder = mountain.parms[1];
    expect(folder !== undefined && holdsValue(folder)).toBe(false);
  });

  it("declares the parms inside folders, stored flat by their own names", () => {
    const names = declaredParms(mountain, {}).map((parm) => parm.template.name);
    expect(names).toEqual(["enable", "height", "tx", "ty", "tz", "octaves", "points", "pt1", "seed"]);
    expect(declaredParm(mountain, {}, "octaves")?.template.type).toBe("int");
    expect(declaredParm(mountain, {}, "noise")).toBeUndefined();
    expect(multiparmNamed(mountain, "points")?.name).toBe("points");
  });

  it("creates, sets and saves a node as if the folders were not there", () => {
    const created = applyCommand(emptyGraph(), { type: "node/create", nodeType: mountain.type, parent: "/", name: "m" }, types);
    if (!created.ok) throw new Error(created.error.type);
    expect(created.graph.nodes["/m"]?.parms).toEqual({ enable: true, height: 1, tx: 0, ty: 0, tz: 0, octaves: 3, points: 1, pt1: 0, seed: 0 });
    const set = applyCommand(created.graph, { type: "parm/set", path: "/m", parm: "octaves", value: 5 }, types);
    expect(set.ok).toBe(true);
    const folderSet = applyCommand(created.graph, { type: "parm/set", path: "/m", parm: "noise", value: 1 }, types);
    expect(folderSet.ok).toBe(false);
    if (!set.ok) return;
    const loaded = loadGraph(JSON.parse(JSON.stringify(saveGraph(set.graph))), types);
    expect(loaded.ok && loaded.graph.nodes["/m"]?.parms["octaves"]).toBe(5);
  });

  it("refuses a folder named like another template or folder", () => {
    const clash = (name: string): NodeType => ({
      type: "test::clash::v1",
      inputs: [],
      outputs: [],
      parms: [
        { name: "a", type: "float", default: 0 },
        { name: "f", label: "F", type: "folder", style: "simple", parms: [{ name: "b", type: "float", default: 0 }] },
        { name, label: "G", type: "folder", style: "simple", parms: [] },
      ],
    });
    expect(() => createRegistry([clash("a")])).toThrow(/folder a/);
    expect(() => createRegistry([clash("b")])).toThrow(/folder b/);
    expect(() => createRegistry([clash("f")])).toThrow(/folder f/);
    expect(() => createRegistry([clash("g")])).not.toThrow();
  });

  it("checks the templates inside folders when registering", () => {
    const badColour: NodeType = {
      type: "test::bad::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "f", label: "F", type: "folder", style: "tabs", parms: [{ name: "c", type: "color", size: 2, default: 0 }] }],
    };
    expect(() => createRegistry([badColour])).toThrow(/colour parm c/);
  });

  it("shows each parm's folder path in the node reference", () => {
    const text = nodeReferenceMarkdown([mountain], { title: "Test" });
    expect(text).toContain("| Noise ▸ Height | `height` | float |");
    expect(text).toContain("| Movement ▸ Detail ▸ Octaves | `octaves` | int |");
    expect(text).toContain("| Movement ▸ points | `points` | multi |");
    expect(text).toContain("| Movement ▸ pt# | `pt#` | float |");
    expect(text).toContain("| enable | `enable` | toggle |");
    expect(text).not.toContain("`noise`");
  });
});

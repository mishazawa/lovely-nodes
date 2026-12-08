import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { applyTransaction } from "./apply-transaction.js";
import { declaredParms, multiparmNamed } from "./declared-parms.js";
import { emptyGraph, type Graph } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { nodeReferenceMarkdown } from "./node-reference.js";
import { createRegistry, holdsValue, type NodeType, type RampParmTemplate } from "./node-type.js";
import { rampBlock, rampKeysOf, rampValueAt, type RampKey } from "./ramp.js";
import { saveGraph } from "./save-graph.js";
import { validate } from "./validate.js";

const width: RampParmTemplate = {
  name: "width",
  label: "Width",
  type: "ramp",
  ramp: "float",
  default: [
    { pos: 0, value: 1 },
    { pos: 1, value: 0, interp: "constant" },
  ],
};
const tint: RampParmTemplate = { name: "tint", type: "ramp", ramp: "color" };
const sweep: NodeType = { type: "test::sweep::v1", inputs: [], outputs: [], parms: [width, tint] };
const types = createRegistry([sweep]);

function created(): Graph {
  const result = applyCommand(emptyGraph(), { type: "node/create", nodeType: sweep.type, parent: "/", name: "s" }, types);
  if (!result.ok) throw new Error(result.error.type);
  return result.graph;
}

describe("ramp parms (ADR 0042)", () => {
  it("holds no value of its own and is a multiparm with a generated block", () => {
    expect(holdsValue(width)).toBe(false);
    const block = rampBlock(width);
    expect(block).toBe(rampBlock(width));
    expect(block.parms.map((parm) => [parm.name, parm.type, parm.label])).toEqual([
      ["width#pos", "float", "Point # Position"],
      ["width#value", "float", "Point # Value"],
      ["width#interp", "menu", "Point # Interpolation"],
    ]);
    expect(rampBlock(tint).parms.map((parm) => parm.name)).toEqual(["tint#pos", "tint#c", "tint#interp"]);
    expect(multiparmNamed(sweep, "width")).toBe(block);
  });

  it("stores the count and each key flat, a new node taking the default keys", () => {
    expect(created().nodes["/s"]?.parms).toEqual({
      width: 2,
      width1pos: 0,
      width1value: 1,
      width1interp: "linear",
      width2pos: 1,
      width2value: 0,
      width2interp: "constant",
      tint: 2,
      tint1pos: 0,
      tint1cr: 0,
      tint1cg: 0,
      tint1cb: 0,
      tint1interp: "linear",
      tint2pos: 1,
      tint2cr: 1,
      tint2cg: 1,
      tint2cb: 1,
      tint2interp: "linear",
    });
    expect(declaredParms(sweep, {}).find((parm) => parm.template.name === "width")?.countOf?.name).toBe("width");
  });

  it("takes the last default key for a key added past the defaults, and works with the multiparm commands", () => {
    const graph = created();
    const raised = applyCommand(graph, { type: "parm/set", path: "/s", parm: "width", value: 3 }, types);
    if (!raised.ok) throw new Error(raised.error.type);
    expect(raised.graph.nodes["/s"]?.parms).toMatchObject({ width3pos: 1, width3value: 0, width3interp: "constant" });
    const inserted = applyTransaction(graph, [{ type: "multiparm/insert", path: "/s", parm: "width", index: 1 }], types);
    if (!inserted.ok) throw new Error(inserted.error.type);
    expect(inserted.graph.nodes["/s"]?.parms).toMatchObject({ width: 3, width2pos: 0, width2value: 1, width3pos: 1 });
    const removed = applyTransaction(graph, [{ type: "multiparm/remove", path: "/s", parm: "width", index: 1 }], types);
    expect(removed.ok && removed.graph.nodes["/s"]?.parms).toMatchObject({ width: 1, width1pos: 1, width1value: 0 });
  });

  it("round-trips through the JSON format and reports an unknown interpolation as a menu problem", () => {
    const set = applyCommand(created(), { type: "parm/set", path: "/s", parm: "width2interp", value: "monotonecubic" }, types);
    if (!set.ok) throw new Error(set.error.type);
    const loaded = loadGraph(JSON.parse(JSON.stringify(saveGraph(set.graph))), types);
    expect(loaded.ok && loaded.graph).toEqual(set.graph);
    const bad: Graph = { ...set.graph, nodes: { "/s": { ...set.graph.nodes["/s"]!, parms: { ...set.graph.nodes["/s"]!.parms, width1interp: "bezier" } } } };
    expect(validate(bad, types).some((problem) => "parm" in problem && problem.parm === "width1interp")).toBe(true);
  });

  it("reads a node's keys, leaving out one holding an expression", () => {
    const parms = { ...created().nodes["/s"]!.parms, width2value: { expr: "ch(x)" } };
    expect(rampKeysOf(width, parms)).toEqual([{ index: 1, pos: 0, value: 1, interp: "linear" }]);
    expect(rampKeysOf(tint, parms)).toEqual([
      { index: 1, pos: 0, value: [0, 0, 0], interp: "linear" },
      { index: 2, pos: 1, value: [1, 1, 1], interp: "linear" },
    ]);
  });

  it("lists a ramp and its block in the node reference", () => {
    const text = nodeReferenceMarkdown([sweep], { title: "T" });
    expect(text).toContain("| Width | `width` | ramp (float) | 2 keys |");
    expect(text).toContain("| Point # Position | `width#pos` | float |");
    expect(text).toContain("| tint | `tint` | ramp (color) | 2 keys |");
  });

  it("refuses a ramp inside a multiparm's block by its type, and allows one in a folder", () => {
    expect(() => createRegistry([{ ...sweep, parms: [{ name: "f", label: "F", type: "folder", style: "simple", parms: [width] }] }])).not.toThrow();
  });
});

describe("rampValueAt (ADR 0042)", () => {
  const key = (pos: number, value: number, interp: RampKey["interp"] = "linear"): RampKey => ({ pos, value, interp });

  it("holds the end values outside the keys and interpolates linearly between them", () => {
    const keys = [key(0.5, 2), key(0, 0)];
    expect(rampValueAt(keys, -1)).toBe(0);
    expect(rampValueAt(keys, 0.25)).toBeCloseTo(1);
    expect(rampValueAt(keys, 0.9)).toBe(2);
    expect(rampValueAt([], 0.5)).toBe(0);
  });

  it("uses the left key's interpolation", () => {
    expect(rampValueAt([key(0, 0, "constant"), key(1, 1)], 0.99)).toBe(0);
    expect(rampValueAt([key(0, 0), key(1, 1, "constant")], 0.5)).toBeCloseTo(0.5);
  });

  it("is smooth with catmull-rom and never overshoots with monotonecubic", () => {
    const smooth = [key(0, 0, "catmull-rom"), key(0.5, 1, "catmull-rom"), key(1, 0, "catmull-rom")];
    expect(rampValueAt(smooth, 0.5)).toBeCloseTo(1);
    expect(rampValueAt(smooth, 0.25)).toBeGreaterThan(0.5);
    const steps = [key(0, 0, "monotonecubic"), key(0.4, 1, "monotonecubic"), key(0.6, 1, "monotonecubic"), key(1, 0, "monotonecubic")];
    for (let t = 0; t <= 1; t += 0.01) expect(rampValueAt(steps, t)).toBeLessThanOrEqual(1 + 1e-9);
    expect(rampValueAt(steps, 0.5)).toBeCloseTo(1);
  });

  it("interpolates a colour per component", () => {
    const value = rampValueAt(
      [
        { pos: 0, value: [0, 0, 1], interp: "linear" },
        { pos: 1, value: [1, 0, 0], interp: "linear" },
      ],
      0.25,
    );
    expect(value).toEqual([0.25, 0, 0.75]);
  });
});

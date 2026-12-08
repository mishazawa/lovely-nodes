import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { declaredParms, instanceIndex, renumberedName } from "./declared-parms.js";
import type { Graph } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { createRegistry, holdsValue, type MultiParmTemplate, type NodeType } from "./node-type.js";
import { fillParms } from "./parms.js";
import { saveGraph } from "./save-graph.js";
import { validate } from "./validate.js";

const pts: MultiParmTemplate = {
  name: "pts",
  type: "multi",
  default: 1,
  parms: [{ name: "c#", label: "Colour #", type: "color", default: 0, size: 4, defaults: [1, 0, 0, 1] }],
};

const nodeType: NodeType = {
  type: "test::colour::v1",
  inputs: [],
  outputs: [],
  parms: [{ name: "cd", label: "Colour", type: "color", default: 1, help: "Base colour." }, pts],
};
const types = createRegistry([nodeType]);

describe("a colour parm (ADR 0036)", () => {
  it("is stored as float components named r, g, b, and a with size 4", () => {
    const declared = declaredParms(nodeType, {});
    expect(declared.map((parm) => [parm.template.name, parm.template.type, holdsValue(parm.template) ? parm.template.default : null])).toEqual([
      ["cdr", "float", 1],
      ["cdg", "float", 1],
      ["cdb", "float", 1],
      ["pts", "int", 1],
      ["c1r", "float", 1],
      ["c1g", "float", 0],
      ["c1b", "float", 0],
      ["c1a", "float", 1],
    ]);
    expect(declared[1]?.tuple).toEqual({ name: "cd", component: 1, color: true });
    expect(declared[1]?.template.label).toBe("Colour");
  });

  it("is filled, set and checked component by component, expressions included", () => {
    const created = fillParms(nodeType, { cdg: 0.5 });
    expect(created).toEqual({ ok: true, parms: { cdr: 1, cdg: 0.5, cdb: 1, pts: 1, c1r: 1, c1g: 0, c1b: 0, c1a: 1 } });
    if (!created.ok) return;
    const graph: Graph = { nodes: { "/a": { type: nodeType.type, parms: created.parms, flags: { display: true } } }, wires: [] };
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "cdb", value: { expr: "(ch cdr)" } }, types).ok).toBe(true);
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "cdb", value: "red" }, types)).toMatchObject({
      ok: false,
      error: { type: "wrong-parm-kind", expected: "float" },
    });
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "cdx", value: 1 }, types).ok).toBe(false);
    expect(validate(graph, types)).toEqual([]);
  });

  it("numbers instances in a multiparm, reading r g b a as its suffixes", () => {
    expect(instanceIndex(pts, "c12a")).toBe(12);
    expect(instanceIndex(pts, "c12x")).toBeNull();
    expect(renumberedName(pts, "c3g", 5)).toBe("c5g");
  });

  it("round-trips through save and load, filling a missing component from its default", () => {
    const loaded = loadGraph(
      { format: "lovely-nodes", version: 1, nodes: { "/a": { type: nodeType.type, parms: { cdr: 0.25 } } }, wires: [] },
      types,
    );
    if (!loaded.ok) throw new Error("load failed");
    expect(loaded.graph.nodes["/a"]?.parms).toMatchObject({ cdr: 0.25, cdg: 1, cdb: 1 });
    const again = loadGraph(saveGraph(loaded.graph), types);
    expect(again.ok && again.graph).toEqual(loaded.graph);
  });

  it("refuses a colour of size 2 when the types are registered", () => {
    const bad: NodeType = { ...nodeType, type: "test::bad::v1", parms: [{ name: "c", type: "color", default: 0, size: 2 }] };
    expect(() => createRegistry([bad])).toThrow(/colour.*3 or 4/);
  });
});

import { createStore, emptyGraph, validate, type ParmTemplate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { demoNodeTypes } from "./demo-types.js";
import { playgroundTypes as types } from "./types.js";

function withoutHelp(parms: readonly ParmTemplate[], owner: string): string[] {
  const missing: string[] = [];
  for (const template of parms) {
    if (template.help === undefined) missing.push(`${owner}/${template.name}`);
    if (template.type === "folder" || template.type === "multi") missing.push(...withoutHelp(template.parms, owner));
  }
  return missing;
}

describe("the demo node types", () => {
  it("are registered in the playground, conditions and folders accepted by createRegistry", () => {
    for (const nodeType of demoNodeTypes) expect(types[nodeType.type]).toBe(nodeType);
  });

  it("give every type a label, description, category and help on every parm", () => {
    const missing: string[] = [];
    for (const nodeType of demoNodeTypes) {
      if (nodeType.label === undefined || nodeType.description === undefined || nodeType.category === undefined) missing.push(nodeType.type);
      missing.push(...withoutHelp(nodeType.parms, nodeType.type));
    }
    expect(missing).toEqual([]);
  });

  it("make a valid network when wired as in Houdini", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const result = store.dispatch([
      { type: "node/create", nodeType: "demo::file::v1", parent: "/", name: "rock" },
      { type: "node/create", nodeType: "demo::mountain::v1", parent: "/", name: "mountain1" },
      { type: "node/create", nodeType: "demo::object_merge::v1", parent: "/", name: "merge_in", parms: { objpath1: "../rock" } },
      { type: "node/create", nodeType: "demo::copytopoints::v1", parent: "/", name: "copy1" },
      { type: "node/create", nodeType: "demo::merge::v1", parent: "/", name: "merge1" },
      { type: "node/create", nodeType: "demo::output::v1", parent: "/", name: "OUT" },
      { type: "wire/connect", from: { node: "/rock", output: 0 }, to: { node: "/mountain1", input: 0 } },
      { type: "wire/connect", from: { node: "/mountain1", output: 0 }, to: { node: "/copy1", input: 0 } },
      { type: "wire/connect", from: { node: "/merge_in", output: 0 }, to: { node: "/copy1", input: 1 } },
      { type: "wire/connect", from: { node: "/copy1", output: 0 }, to: { node: "/merge1", input: 0 } },
      { type: "wire/connect", from: { node: "/merge1", output: 0 }, to: { node: "/OUT", input: 0 } },
    ]);
    expect(result.ok).toBe(true);
    expect(validate(store.getGraph(), types)).toEqual([]);
    const mountain = store.getGraph().nodes["/mountain1"];
    expect(mountain?.parms).toMatchObject({ height: 1, offsetx: 0, speedy: 0.5, lowr: 0.1, higha: 1, seed: 0 });
  });
});

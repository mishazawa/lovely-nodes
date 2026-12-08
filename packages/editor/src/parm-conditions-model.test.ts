import { describe, expect, it } from "vitest";
import { parmPanelModel, type PanelParm, type PanelRow, type ParmPanelModelOptions } from "./parm-panel-model.js";
import { conditionGraph, conditionTypes } from "./test/folder-fixtures.js";

/** Every parm drawn in `rows`, nested folders included (every tab, open or not). */
function drawn(rows: readonly PanelRow[]): PanelParm[] {
  return rows.flatMap((row): PanelParm[] => {
    switch (row.kind) {
      case "parm":
      case "count":
        return [row.parm];
      case "tuple":
        return [...row.parms];
      case "instance":
        return [];
      case "tabs":
        return row.tabs.flatMap((tab) => drawn(tab.rows));
      case "folder":
        return drawn(row.folder.rows);
      case "ramp":
        return [row.count, ...drawn(row.rows)];
    }
  });
}

function modelOf(parms: Parameters<typeof conditionGraph>[0] = {}, evaluateParm?: ParmPanelModelOptions["evaluateParm"]) {
  const model = parmPanelModel(conditionGraph(parms), conditionTypes, "/c", [], { evaluateParm });
  if (model === null) throw new Error("no model");
  return model;
}

function state(parms: Parameters<typeof conditionGraph>[0] = {}, evaluateParm?: ParmPanelModelOptions["evaluateParm"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const parm of drawn(modelOf(parms, evaluateParm).rows)) result[parm.name] = parm.disabled ? "disabled" : "on";
  return result;
}

describe("parmPanelModel: Disable When / Hide When (ADR 0041)", () => {
  it("disables and hides parms by the values the node holds", () => {
    expect(state()).toMatchObject({ seed: "disabled", go: "disabled", tx: "disabled" });
    expect(state()).not.toHaveProperty("amp");
    expect(state({ mode: "noise", rough: true })).toMatchObject({ seed: "on", amp: "on", go: "on", tx: "on" });
  });

  it("leaves a hidden tab out of its row", () => {
    const tabsOf = (parms: Parameters<typeof conditionGraph>[0]) => {
      const row = modelOf(parms).rows.find((candidate) => candidate.kind === "tabs");
      return row?.kind === "tabs" ? row.tabs.map((tab) => tab.name) : [];
    };
    expect(tabsOf({})).toEqual(["main"]);
    expect(tabsOf({ mode: "noise" })).toEqual(["main", "extra"]);
  });

  it("reads # as the same instance of a multiparm", () => {
    expect(state({ use2: false })).toMatchObject({ pt1: "on", pt2: "disabled" });
  });

  it("disables a parm like a read-only one: no slider", () => {
    const seed = modelOf().parms.find((parm) => parm.name === "seed");
    expect(seed?.readOnly).toBe(true);
    expect(seed?.slider).toBeNull();
  });

  it("compares a parm holding an expression through the host's value, else not at all", () => {
    expect(state({ mode: { expr: "(ch ../m)" } })).toMatchObject({ seed: "on" });
    expect(state({ mode: { expr: "(ch ../m)" } }, (_path, parm) => (parm === "mode" ? "linear" : undefined))).toMatchObject({ seed: "disabled" });
    // A host value of another kind counts as none.
    expect(state({ mode: { expr: "(ch ../m)" } }, () => 3)).toMatchObject({ seed: "on" });
  });
});

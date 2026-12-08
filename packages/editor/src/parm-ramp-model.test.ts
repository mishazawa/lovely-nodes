import { describe, expect, it } from "vitest";
import { parmPanelModel, type PanelRow } from "./parm-panel-model.js";
import { rampGraph, rampTypes } from "./test/folder-fixtures.js";

function rampRow(rows: readonly PanelRow[] | undefined, name: string): Extract<PanelRow, { kind: "ramp" }> {
  const row = rows?.find((candidate) => candidate.kind === "ramp" && candidate.name === name);
  if (row?.kind !== "ramp") throw new Error(`no ramp ${name}`);
  return row;
}

describe("parmPanelModel: ramps (ADR 0042)", () => {
  it("lays out a ramp as one row with its keys, then the selected key's fields", () => {
    const model = parmPanelModel(rampGraph(), rampTypes, "/r", []);
    const width = rampRow(model?.rows, "width");
    expect(width).toMatchObject({ label: "Width", help: "Thickness along the curve.", ramp: "float", selected: 1, disabled: false });
    expect(width.count.name).toBe("width");
    expect(width.keys).toEqual([
      { index: 1, pos: 0, value: 0, interp: "linear" },
      { index: 2, pos: 1, value: 1, interp: "linear" },
    ]);
    expect(width.rows.map((row) => (row.kind === "parm" ? row.parm.name : row.kind === "tuple" ? row.name : row.kind))).toEqual([
      "width1pos",
      "width1value",
      "width1interp",
    ]);
    const tint = rampRow(model?.rows, "tint");
    expect(tint.rows.map((row) => (row.kind === "tuple" ? `tuple ${row.name} ${String(row.color)}` : row.kind === "parm" ? row.parm.name : row.kind))).toEqual([
      "tint1pos",
      "tuple tint1c true",
      "tint1interp",
    ]);
    // Every key's parms are still in the flat list.
    expect(model?.parms.map((parm) => parm.name)).toContain("width2value");
  });

  it("shows the key the panel remembers, kept within the keys there are", () => {
    const second = rampRow(parmPanelModel(rampGraph(), rampTypes, "/r", [], { rampKeys: { width: 2 } })?.rows, "width");
    expect(second.selected).toBe(2);
    expect(second.rows[0]?.kind === "parm" && second.rows[0].parm.name).toBe("width2pos");
    const past = rampRow(parmPanelModel(rampGraph(), rampTypes, "/r", [], { rampKeys: { width: 9 } })?.rows, "width");
    expect(past.selected).toBe(2);
    const none = rampRow(parmPanelModel(rampGraph({ width: 0 }), rampTypes, "/r", [], {})?.rows, "width");
    expect(none.selected).toBe(0);
    expect(none.rows).toEqual([]);
  });

  it("leaves out of the keys one holding an expression, but still lets it be selected", () => {
    const row = rampRow(parmPanelModel(rampGraph({ width2pos: { expr: "x" } }), rampTypes, "/r", [], { rampKeys: { width: 2 } })?.rows, "width");
    expect(row.keys.map((key) => key.index)).toEqual([1]);
    expect(row.selected).toBe(2);
  });
});

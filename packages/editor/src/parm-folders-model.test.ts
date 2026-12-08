import { describe, expect, it } from "vitest";
import type { AdapterProblem } from "./adapter-problem.js";
import { parmPanelModel, type PanelRow } from "./parm-panel-model.js";
import { folderTypes, mountainGraph } from "./test/folder-fixtures.js";

/** A row as a short line: what tests compare. */
function outline(rows: readonly PanelRow[]): unknown[] {
  return rows.map((row) => {
    switch (row.kind) {
      case "parm":
      case "count":
        return `${row.kind} ${row.parm.name}`;
      case "tuple":
        return `tuple ${row.name}`;
      case "instance":
        return `instance ${row.multi} ${row.index}`;
      case "tabs":
        return { tabs: row.tabs.map((tab) => ({ [`${tab.name}${tab.open ? " (open)" : ""}`]: outline(tab.rows) })) };
      case "folder":
        return { [`${row.folder.style} ${row.folder.name}${row.folder.open ? " (open)" : ""}`]: outline(row.folder.rows) };
    }
  });
}

describe("parmPanelModel: folders (ADR 0040)", () => {
  it("lays out a row of tabs, a collapsed folder inside one and a simple folder", () => {
    const model = parmPanelModel(mountainGraph(), folderTypes, "/m1", []);
    expect(outline(model?.rows ?? [])).toEqual([
      "parm enable",
      {
        tabs: [
          { "noise (open)": ["parm height", "tuple t"] },
          { movement: [{ "collapsible detail": ["parm octaves"] }, "count points", "instance points 1", "parm pt1"] },
        ],
      },
      { "simple output (open)": ["parm name"] },
      "parm seed",
    ]);
    // Every parm is still in the flat list, in reading order.
    expect(model?.parms.map((parm) => parm.name)).toEqual(["enable", "height", "tx", "ty", "tz", "octaves", "points", "pt1", "name", "seed"]);
  });

  it("opens the tab and the folders the panel remembers", () => {
    const model = parmPanelModel(mountainGraph(), folderTypes, "/m1", [], { folders: { tabs: { noise: "movement" }, open: { detail: true } } });
    const tabs = model?.rows[1];
    if (tabs?.kind !== "tabs") throw new Error("no tabs row");
    expect(tabs.key).toBe("noise");
    expect(tabs.tabs.map((tab) => [tab.name, tab.open])).toEqual([
      ["noise", false],
      ["movement", true],
    ]);
    const detail = tabs.tabs[1]?.rows[0];
    expect(detail?.kind === "folder" && detail.folder.open).toBe(true);
  });

  it("opens the first tab when the remembered one is not in the row", () => {
    const model = parmPanelModel(mountainGraph(), folderTypes, "/m1", [], { folders: { tabs: { noise: "gone" }, open: {} } });
    const tabs = model?.rows[1];
    expect(tabs?.kind === "tabs" && tabs.tabs.map((tab) => tab.open)).toEqual([true, false]);
  });

  it("marks a folder holding a parm with a problem, through nested folders", () => {
    const problem: AdapterProblem = { type: "adapter", path: "/m1", severity: "warning", message: "too many", parm: "octaves" };
    const model = parmPanelModel(mountainGraph(), folderTypes, "/m1", [problem]);
    const tabs = model?.rows[1];
    if (tabs?.kind !== "tabs") throw new Error("no tabs row");
    expect(tabs.tabs.map((tab) => tab.severity)).toEqual([null, "warning"]);
    const detail = tabs.tabs[1]?.rows[0];
    expect(detail?.kind === "folder" && detail.folder.severity).toBe("warning");
    expect(tabs.tabs[0]?.help).toBe("How the surface is pushed.");
  });
});

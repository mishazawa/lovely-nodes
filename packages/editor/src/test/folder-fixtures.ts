import { createRegistry, type Graph, type NodeTypeRegistry, type ParmValue } from "@lovely-nodes/core";

/**
 * A node type with folders (ADR 0040): a parm before them, a row of two tabs
 * (the second holding a collapsed folder and a multiparm), a simple folder, a
 * parm after them.
 */
export const folderTypes: NodeTypeRegistry = createRegistry([
  {
    type: "test::mountain::v1",
    inputs: [],
    outputs: [{ type: "geo" }],
    parms: [
      { name: "enable", label: "Enable", type: "toggle", default: true },
      {
        name: "noise",
        label: "Noise",
        type: "folder",
        style: "tabs",
        help: "How the surface is pushed.",
        parms: [
          { name: "height", label: "Height", type: "float", default: 1 },
          { name: "t", label: "Offset", type: "float", size: 3, default: 0 },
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
          { name: "points", label: "Points", type: "multi", default: 1, parms: [{ name: "pt#", label: "Point #", type: "float", default: 0 }] },
        ],
      },
      {
        name: "output",
        label: "Output",
        type: "folder",
        style: "simple",
        parms: [{ name: "name", label: "Name", type: "string", default: "out" }],
      },
      { name: "seed", label: "Seed", type: "int", default: 0 },
    ],
  },
  { type: "test::other::v1", inputs: [], outputs: [{ type: "geo" }], parms: [{ name: "x", type: "float", default: 0 }] },
]);

/** Two mountains (`/m1` with the display flag, `/m2`) and another node, `/o`. */
export function mountainGraph(): Graph {
  const parms = { enable: true, height: 1, tx: 0, ty: 0, tz: 0, octaves: 3, points: 1, pt1: 0, name: "out", seed: 0 };
  return {
    nodes: {
      "/m1": { type: "test::mountain::v1", parms, flags: { display: true } },
      "/m2": { type: "test::mountain::v1", parms, flags: {} },
      "/o": { type: "test::other::v1", parms: { x: 0 }, flags: {} },
    },
    wires: [],
  };
}

/**
 * A node type with Disable When / Hide When (ADR 0041): a menu `mode` and a toggle
 * `rough`; `seed` disabled unless the mode is noise, `amp` hidden while rough is off,
 * a tab hidden in linear mode, and a multiparm whose `pt#` is disabled while its
 * own `use#` is off.
 */
export const conditionTypes: NodeTypeRegistry = createRegistry([
  {
    type: "test::cond::v1",
    inputs: [],
    outputs: [{ type: "geo" }],
    parms: [
      { name: "mode", label: "Mode", type: "menu", default: "linear", menuItems: ["linear", "noise"] },
      { name: "rough", label: "Rough", type: "toggle", default: false },
      { name: "seed", label: "Seed", type: "int", default: 1, disableWhen: "{ mode != noise }" },
      { name: "amp", label: "Amplitude", type: "float", default: 1, hideWhen: "{ rough == 0 }" },
      { name: "main", label: "Main", type: "folder", style: "tabs", parms: [{ name: "size", type: "float", default: 1 }] },
      {
        name: "extra",
        label: "Extra",
        type: "folder",
        style: "tabs",
        hideWhen: "{ mode == linear }",
        parms: [{ name: "bias", type: "float", default: 0 }],
      },
      {
        name: "box",
        label: "Box",
        type: "folder",
        style: "simple",
        disableWhen: "{ rough == 0 }",
        parms: [{ name: "go", label: "Go", type: "button" }, { name: "t", type: "float", size: 2, default: 0 }],
      },
      {
        name: "pts",
        label: "Points",
        type: "multi",
        default: 2,
        parms: [
          { name: "use#", type: "toggle", default: true },
          { name: "pt#", type: "float", default: 0, disableWhen: "{ use# == 0 }" },
        ],
      },
    ],
  },
]);

/** `/c` of `test::cond::v1` with `parms` over its defaults. */
export function conditionGraph(parms: Readonly<Record<string, ParmValue>> = {}): Graph {
  const defaults = { mode: "linear", rough: false, seed: 1, amp: 1, size: 1, bias: 0, tx: 0, ty: 0, pts: 2, use1: true, pt1: 0, use2: true, pt2: 0 };
  return { nodes: { "/c": { type: "test::cond::v1", parms: { ...defaults, ...parms }, flags: { display: true } } }, wires: [] };
}

/** A node type with a float ramp and a colour ramp (ADR 0042). */
export const rampTypes: NodeTypeRegistry = createRegistry([
  {
    type: "test::ramps::v1",
    inputs: [],
    outputs: [{ type: "geo" }],
    parms: [
      {
        name: "width",
        label: "Width",
        type: "ramp",
        ramp: "float",
        help: "Thickness along the curve.",
        default: [
          { pos: 0, value: 0 },
          { pos: 1, value: 1 },
        ],
      },
      { name: "tint", label: "Tint", type: "ramp", ramp: "color" },
    ],
  },
]);

/** `/r` of `test::ramps::v1` with its default keys, `parms` over them. */
export function rampGraph(parms: Readonly<Record<string, ParmValue>> = {}): Graph {
  const defaults = {
    width: 2,
    width1pos: 0,
    width1value: 0,
    width1interp: "linear",
    width2pos: 1,
    width2value: 1,
    width2interp: "linear",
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
  };
  return { nodes: { "/r": { type: "test::ramps::v1", parms: { ...defaults, ...parms }, flags: { display: true } } }, wires: [] };
}

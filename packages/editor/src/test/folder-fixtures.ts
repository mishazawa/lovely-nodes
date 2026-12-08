import { createRegistry, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";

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

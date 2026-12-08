// Add, after Houdini's Add SOP: points given one by one in a multiparm (Use Point,
// Position), appended after the input's, and the input's primitives deleted with its
// points kept.
import { emptyGeometry, mergeGeometries, polygonGeometry, removeElements, type Geometry } from "../geometry/index.js";
import { instanceName, multiparmCount, toggleParm, vectorParm, vectorParms, type MultiParmDeclaration, type Operation, type OperationDeclaration, type Parms } from "./declaration.js";

const pointsMultiparm: MultiParmDeclaration = {
  name: "points",
  label: "Number of Points",
  default: 0,
  help: "How many points to add, each with its own Use Point and Position.",
  parms: [
    { name: "usept#", label: "Point #", kind: "toggle", default: true, help: "Add this point; off leaves it out." },
    ...vectorParms("pt#", "Position", 0, "Where the point is.", [-10, 10]),
  ],
};

export const addDeclaration: OperationDeclaration = {
  name: "add",
  label: "Add",
  description: "Adds the points listed under Number of Points, after the input's points. Can delete the input's primitives and keep its points, and remove points no primitive uses.",
  aliases: ["point", "points"],
  inputs: [{ label: "Geometry", required: false }],
  parms: [
    {
      name: "keep",
      label: "Delete Geometry But Keep Points",
      kind: "toggle",
      default: false,
      help: "Remove every primitive of the input (and its vertices); its points stay, with their attributes and groups.",
    },
    {
      name: "remove",
      label: "Remove Unused Points",
      kind: "toggle",
      default: false,
      help: "Remove the input's points that no primitive uses. Points added here are kept.",
    },
  ],
  multiparms: [pointsMultiparm],
};

/** The positions of the points to add, `xyz` each: the instances whose Use Point is on. */
export function addedPositions(parms: Parms): number[] {
  const out: number[] = [];
  const count = multiparmCount(parms, pointsMultiparm);
  for (let index = 1; index <= count; index++) {
    if (!toggleParm(parms, instanceName("usept#", index), true)) continue;
    out.push(...vectorParm(parms, instanceName("pt#", index), 0));
  }
  return out;
}

/** The input with its primitives removed (`keep`), then its unused points removed (`remove`). */
export function keepPoints(geometry: Geometry, deletePrimitives: boolean, removeUnused: boolean): Geometry {
  let out = geometry;
  if (deletePrimitives && out.primitives.count > 0) out = removeElements(out, { primitives: new Uint8Array(out.primitives.count).fill(1) });
  if (removeUnused) {
    const unused = new Uint8Array(out.points.count).fill(1);
    for (let v = 0; v < out.vertices.count; v++) unused[out.vertexPoint[v] as number] = 0;
    if (unused.includes(1)) out = removeElements(out, { points: unused });
  }
  return out;
}

export const add: Operation = {
  declaration: addDeclaration,
  run(inputs, parms) {
    const base = keepPoints(inputs[0] ?? emptyGeometry(), toggleParm(parms, "keep", false), toggleParm(parms, "remove", false));
    const positions = addedPositions(parms);
    if (positions.length === 0) return { geometry: base, problems: [], log: [] };
    const added = polygonGeometry(new Float32Array(positions), new Int32Array(0), new Int32Array(1));
    const merged = mergeGeometries([base, added]);
    const conflicts = merged.conflicts.map((message) => ({ severity: "warning" as const, message }));
    return { geometry: merged.geometry, problems: conflicts, log: [] };
  },
};

// Add, after Houdini's Add SOP: points typed as positions, appended after the input's,
// and the input's primitives deleted with its points kept. The points are text, as
// Curve's coordinates, until lovely-nodes has multiparms (mishazawa/lovely-nodes#252).
import { emptyGeometry, mergeGeometries, polygonGeometry, removeElements, type Geometry } from "../geometry/index.js";
import { parseCoords } from "./curve.js";
import { stringParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";

export const addDeclaration: OperationDeclaration = {
  name: "add",
  label: "Add",
  description: "Adds points at the positions listed in Points, after the input's points. Can delete the input's primitives and keep its points, and remove points no primitive uses.",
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
    {
      name: "points",
      label: "Points",
      kind: "string",
      default: "",
      help: "Points to add, separated by spaces, each as x,y,z (missing components are 0), e.g. 0,0,0 1,0,0 0,1,0.",
    },
  ],
};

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
    const { positions, problems } = parseCoords(stringParm(parms, "points", ""));
    if (positions.length === 0) return { geometry: base, problems, log: [] };
    const added = polygonGeometry(new Float32Array(positions), new Int32Array(0), new Int32Array(1));
    const merged = mergeGeometries([base, added]);
    const conflicts = merged.conflicts.map((message) => ({ severity: "warning" as const, message }));
    return { geometry: merged.geometry, problems: [...problems, ...conflicts], log: [] };
  },
};

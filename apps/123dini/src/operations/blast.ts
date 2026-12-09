// Blast: deletes the points or primitives of a group, or everything else.
import { emptyGeometry, groupTableOf, patternMask, removeElements, type Geometry } from "../geometry/index.js";
import { toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupClass, groupParm, groupPattern, groupTypeParm } from "./groupParms.js";

export const blastDeclaration: OperationDeclaration = {
  name: "blast",
  selector: { parm: "group", classes: ["primitive", "point"], typeParm: "grouptype" },
  label: "Blast",
  description:
    "Deletes the points or primitives Group names, or with Delete Non Selected everything else. A primitive left with no vertices goes too.",
  aliases: ["delete", "remove"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    groupParm("What to delete: group names, globs, numbers and ranges, `^` to exclude. Empty deletes nothing (everything with Delete Non Selected)."),
    groupTypeParm,
    {
      name: "negate",
      label: "Delete Non Selected",
      kind: "toggle",
      default: false,
      help: "Keep what Group names and delete the rest.",
    },
    {
      name: "removeunused",
      label: "Delete Unused Points",
      kind: "toggle",
      default: true,
      help: "When deleting primitives, also delete the points only they used. Points no primitive used before stay.",
    },
  ],
};

export const blast: Operation = {
  declaration: blastDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) {
      return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    }
    const pattern = groupPattern(parms);
    const negate = toggleParm(parms, "negate", false);
    // An empty Group names nothing here, unlike the other nodes: an empty Blast deletes nothing.
    if (pattern === "" && !negate) return { geometry: input, problems: [], log: [] };
    const elementClass = groupClass(input, parms);
    const selected = pattern === "" ? new Uint8Array(groupTableOf(input, elementClass).count) : patternMask(groupTableOf(input, elementClass), pattern);
    const doomed = negate ? inverted(selected) : selected;
    if (!doomed.includes(1)) return { geometry: input, problems: [], log: [] };
    const geometry =
      elementClass === "point"
        ? deletePoints(input, doomed)
        : deletePrimitives(input, doomed, toggleParm(parms, "removeunused", true));
    return { geometry, problems: [], log: [] };
  },
};

function inverted(mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] === 1 ? 0 : 1;
  return out;
}

/** Deletes the points, their vertices, and the primitives that lose every vertex. */
function deletePoints(geometry: Geometry, points: Uint8Array): Geometry {
  const { vertexPoint, primStart } = geometry;
  const primitives = new Uint8Array(geometry.primitives.count);
  for (let prim = 0; prim < primitives.length; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    let left = 0;
    for (let v = start; v < end; v++) if (points[vertexPoint[v] as number] !== 1) left++;
    if (end > start && left === 0) primitives[prim] = 1;
  }
  return removeElements(geometry, { points, primitives });
}

/** Deletes the primitives and, with `removeUnused`, the points only they used. */
function deletePrimitives(geometry: Geometry, primitives: Uint8Array, removeUnused: boolean): Geometry {
  if (!removeUnused) return removeElements(geometry, { primitives });
  const { vertexPoint, primStart } = geometry;
  // 0: no primitive uses the point, 1: only deleted ones, 2: a kept one.
  const use = new Uint8Array(geometry.points.count);
  for (let prim = 0; prim < primitives.length; prim++) {
    const kept = primitives[prim] !== 1;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const point = vertexPoint[v] as number;
      if (kept) use[point] = 2;
      else if (use[point] === 0) use[point] = 1;
    }
  }
  const points = new Uint8Array(use.length);
  for (let point = 0; point < use.length; point++) points[point] = use[point] === 1 ? 1 : 0;
  return removeElements(geometry, { primitives, points });
}

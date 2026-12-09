// Reverse: turns the vertex order of primitives round, so polygons face the other way
// and polylines start at their old end; optionally negates their N to match.
import {
  emptyGeometry,
  getAttribute,
  isEveryElement,
  patternMask,
  reversePrimitives,
  withAttribute,
  type Geometry,
} from "../geometry/index.js";
import { toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

export const reverseDeclaration: OperationDeclaration = {
  name: "reverse",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Reverse",
  description: "Reverses the vertex order of primitives: polygons face the other way, polylines run from their other end.",
  aliases: ["flip"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry whose primitives are reversed." }],
  parms: [
    groupParm("Primitives to reverse: a pattern, empty for all."),
    {
      name: "revnormals",
      label: "Reverse Normals",
      kind: "toggle",
      default: true,
      help: "Also negate a vector N on the reversed primitives and their vertices, so it keeps matching their facing. Point N is left alone: a point may be shared.",
    },
  ],
};

export const reverse: Operation = {
  declaration: reverseDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const mask = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    let geometry = reversePrimitives(input, mask);
    if (geometry !== input && toggleParm(parms, "revnormals", true)) geometry = negateNormals(geometry, mask);
    return { geometry, problems: [], log: [] };
  },
};

/** Negates vector N on the masked primitives and their vertices; new columns, the input's untouched. */
function negateNormals(geometry: Geometry, mask: Uint8Array | undefined): Geometry {
  let result = geometry;
  const primN = getAttribute(geometry, "primitive", "N");
  if (primN !== undefined && primN.type === "vector") {
    const values = Float32Array.from(primN.values);
    for (let prim = 0; prim < geometry.primitives.count; prim++) {
      if (mask !== undefined && mask[prim] === 0) continue;
      for (let k = 0; k < 3; k++) values[prim * 3 + k] = -(values[prim * 3 + k] as number);
    }
    result = withAttribute(result, "primitive", "N", { ...primN, values });
  }
  const vertexN = getAttribute(geometry, "vertex", "N");
  if (vertexN !== undefined && vertexN.type === "vector") {
    const values = Float32Array.from(vertexN.values);
    for (let prim = 0; prim < geometry.primitives.count; prim++) {
      if (mask !== undefined && mask[prim] === 0) continue;
      for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
        for (let k = 0; k < 3; k++) values[v * 3 + k] = -(values[v * 3 + k] as number);
      }
    }
    result = withAttribute(result, "vertex", "N", { ...vertexN, values });
  }
  return result;
}

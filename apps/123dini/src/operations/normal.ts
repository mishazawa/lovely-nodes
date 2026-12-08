// Normal: computes `N` from the shape of the faces, on points, vertices (the default),
// primitives or the detail. Vertex normals keep edges sharper than the cusp angle hard.
import {
  computeDetailNormal,
  computePointNormals,
  computePrimitiveNormals,
  computeVertexNormals,
  createAttribute,
  emptyGeometry,
  getAttribute,
  isEveryElement,
  patternMask,
  withAttribute,
  withoutAttribute,
  type ElementClass,
  type Geometry,
  type NormalWeighting,
} from "../geometry/index.js";
import { menuToken, numberParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

const typeParm: ParmDeclaration = {
  name: "type",
  label: "Add Normals To",
  kind: "menu",
  default: "vertices",
  menu: [
    { token: "points", label: "Points" },
    { token: "vertices", label: "Vertices" },
    { token: "primitives", label: "Primitives" },
    { token: "detail", label: "Detail" },
  ],
  help: "Where N goes. Vertices keep edges sharper than the Cusp Angle hard; points are smooth everywhere.",
};

const methodParm: ParmDeclaration = {
  name: "method",
  label: "Weighting Method",
  kind: "menu",
  default: "angle",
  menu: [
    { token: "equal", label: "Each Vertex Equally" },
    { token: "angle", label: "By Vertex Angle" },
    { token: "area", label: "By Face Area" },
  ],
  help: "How much each face around a point counts: the same, by its corner's angle there, or by its area.",
};

export const normalDeclaration: OperationDeclaration = {
  name: "normal",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Normal",
  description: "Computes the normal attribute N from the faces, on points, vertices, primitives or the detail.",
  aliases: ["normals", "facet"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry to add N to; only closed polygons count as faces." }],
  parms: [
    groupParm("Primitives whose normals are computed: a pattern, empty for all. Other faces do not count, and elements away from these keep their N."),
    typeParm,
    { name: "cuspangle", label: "Cusp Angle", kind: "float", default: 60, range: [0, 180], help: "Vertices only: faces meeting at a sharper angle than this, in degrees, keep a hard edge. 180 smooths everything, 0 gives flat faces." },
    methodParm,
  ],
};

const CLASS_OF: Readonly<Record<string, ElementClass>> = { points: "point", vertices: "vertex", primitives: "primitive", detail: "detail" };

export const normal: Operation = {
  declaration: normalDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const elementClass = CLASS_OF[menuToken(parms, typeParm)] ?? "vertex";
    const pattern = groupPattern(parms);
    const faces = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const options = { weighting: menuToken(parms, methodParm) as NormalWeighting, cuspAngle: numberParm(parms, "cuspangle", 60), faces };

    let computed: Float32Array;
    if (elementClass === "point") computed = computePointNormals(input, options);
    else if (elementClass === "vertex") computed = computeVertexNormals(input, options);
    else if (elementClass === "primitive") computed = computePrimitiveNormals(input, options);
    else computed = computeDetailNormal(input, options);

    const values = faces === undefined || elementClass === "detail" ? computed : keepOutside(input, elementClass, computed, faces);
    let geometry: Geometry = withAttribute(input, elementClass, "N", { ...createAttribute("vector", 0), values });
    // N on points and on vertices would compete (the vertex one wins in the viewport):
    // keep only the one just made.
    // houdini-check: whether Houdini's Normal removes N from the other class.
    if (elementClass === "point" && getAttribute(geometry, "vertex", "N") !== undefined) geometry = withoutAttribute(geometry, "vertex", "N");
    if (elementClass === "vertex" && getAttribute(geometry, "point", "N") !== undefined) geometry = withoutAttribute(geometry, "point", "N");
    return { geometry, problems: [], log: [] };
  },
};

/** The computed rows for elements of the group's faces; every other row keeps the input's vector N, or zero. */
function keepOutside(input: Geometry, elementClass: ElementClass, computed: Float32Array, faces: Uint8Array): Float32Array {
  const old = getAttribute(input, elementClass, "N");
  const out = old !== undefined && old.type === "vector" ? Float32Array.from(old.values) : new Float32Array(computed.length);
  const take = (row: number) => out.set(computed.subarray(row * 3, row * 3 + 3), row * 3);
  for (let prim = 0; prim < input.primitives.count; prim++) {
    if (faces[prim] === 0) continue;
    if (elementClass === "primitive") {
      take(prim);
      continue;
    }
    for (let v = input.primStart[prim] as number; v < (input.primStart[prim + 1] as number); v++) {
      take(elementClass === "vertex" ? v : (input.vertexPoint[v] as number));
    }
  }
  return out;
}

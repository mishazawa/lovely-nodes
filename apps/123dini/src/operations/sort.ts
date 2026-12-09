// Sort: renumbers points and primitives, as Houdini's Sort: by vertex order, at
// random, along an axis or a vector, by an attribute, or reversed; then optionally
// the whole order turned round.
import {
  getAttribute,
  hashRandom,
  positions,
  reorderPoints,
  reorderPrimitives,
  sortOrder,
  emptyGeometry,
  type Geometry,
} from "../geometry/index.js";
import { menuToken, numberParm, stringParm, toggleParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

const KEYS = [
  { token: "none", label: "No Change" },
  { token: "random", label: "Random" },
  { token: "x", label: "By X" },
  { token: "y", label: "By Y" },
  { token: "z", label: "By Z" },
  { token: "vector", label: "Along Vector" },
  { token: "attribute", label: "By Attribute" },
  { token: "reverse", label: "Reverse" },
];

const pointKeyParm: ParmDeclaration = {
  name: "ptsort",
  label: "Point Sort",
  kind: "menu",
  default: "none",
  menu: [...KEYS.slice(0, 1), { token: "vertex", label: "By Vertex Order" }, ...KEYS.slice(1)],
  help: "How to renumber points. By Vertex Order: in the order primitives first use them.",
};
const primKeyParm: ParmDeclaration = { name: "primsort", label: "Primitive Sort", kind: "menu", default: "none", menu: KEYS, help: "How to renumber primitives; positions are their centroids." };

export const sortDeclaration: OperationDeclaration = {
  name: "sort",
  label: "Sort",
  description: "Renumbers points and primitives: by vertex order, at random, along an axis or a vector, by an attribute, or reversed.",
  aliases: ["reorder", "renumber"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    pointKeyParm,
    { name: "pointseed", label: "Point Seed", kind: "float", default: 0, help: "The seed of Random for points." },
    ...vectorParms("pointdir", "Point Vector", 0, "The direction Along Vector sorts points by."),
    { name: "pointattrib", label: "Point Attribute", kind: "string", default: "", help: "The point attribute By Attribute sorts by (its first component)." },
    { name: "pointrev", label: "Reverse Point Sort", kind: "toggle", default: false, help: "Turn the point order round after sorting." },
    primKeyParm,
    { name: "primseed", label: "Primitive Seed", kind: "float", default: 0, help: "The seed of Random for primitives." },
    ...vectorParms("primdir", "Primitive Vector", 0, "The direction Along Vector sorts primitives by."),
    { name: "primattrib", label: "Primitive Attribute", kind: "string", default: "", help: "The primitive attribute By Attribute sorts by (its first component)." },
    { name: "primrev", label: "Reverse Primitive Sort", kind: "toggle", default: false, help: "Turn the primitive order round after sorting." },
  ],
};

/** Per primitive, the average of its points' positions. */
function centroids(geometry: Geometry): Float32Array {
  const p = positions(geometry).values;
  const out = new Float32Array(geometry.primitives.count * 3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = start; v < end; v++) {
      const point = (geometry.vertexPoint[v] as number) * 3;
      for (let c = 0; c < 3; c++) out[prim * 3 + c] = (out[prim * 3 + c] as number) + (p[point + c] as number) / (end - start);
    }
  }
  return out;
}

/** The sort keys of `count` rows, or a problem; undefined for No Change. */
function keysFor(
  key: string,
  count: number,
  places: Float32Array,
  options: { readonly seed: number; readonly direction: readonly number[]; readonly attribute: () => ArrayLike<number> | undefined; readonly firstUse?: () => Float64Array },
): Float64Array | string | undefined {
  const keys = new Float64Array(count);
  if (key === "none") return undefined;
  if (key === "reverse") for (let i = 0; i < count; i++) keys[i] = -i;
  else if (key === "random") for (let i = 0; i < count; i++) keys[i] = hashRandom(options.seed, i);
  else if (key === "x" || key === "y" || key === "z") {
    const c = key === "x" ? 0 : key === "y" ? 1 : 2;
    for (let i = 0; i < count; i++) keys[i] = places[i * 3 + c] as number;
  } else if (key === "vector") {
    const [dx, dy, dz] = options.direction as [number, number, number];
    for (let i = 0; i < count; i++) keys[i] = (places[i * 3] as number) * dx + (places[i * 3 + 1] as number) * dy + (places[i * 3 + 2] as number) * dz;
  } else if (key === "attribute") {
    const values = options.attribute();
    if (values === undefined) return "the sort attribute does not exist or is a string";
    const size = values.length / Math.max(1, count);
    for (let i = 0; i < count; i++) keys[i] = values[i * size] as number;
  } else if (key === "vertex" && options.firstUse !== undefined) return options.firstUse();
  return keys;
}

/** A numeric attribute's values, or undefined. */
function numericValues(geometry: Geometry, elementClass: "point" | "primitive", name: string): ArrayLike<number> | undefined {
  const attribute = getAttribute(geometry, elementClass, name.trim());
  return attribute === undefined || attribute.type === "string" ? undefined : attribute.values;
}

function ordered(keys: Float64Array | undefined, count: number, reverse: boolean): Int32Array | undefined {
  if (keys === undefined && !reverse) return undefined;
  const order = keys === undefined ? Int32Array.from({ length: count }, (_, i) => i) : sortOrder(keys);
  return reverse ? order.reverse() : order;
}

export const sort: Operation = {
  declaration: sortDeclaration,
  run(inputs, parms) {
    let geometry = inputs[0];
    if (geometry === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const problems: { severity: "warning"; message: string }[] = [];
    const input = geometry;

    const pointKeys = keysFor(menuToken(parms, pointKeyParm), input.points.count, positions(input).values, {
      seed: numberParm(parms, "pointseed", 0),
      direction: vectorParm(parms, "pointdir", 0),
      attribute: () => numericValues(input, "point", stringParm(parms, "pointattrib", "")),
      firstUse: () => {
        const first = new Float64Array(input.points.count).fill(Infinity);
        for (let v = input.vertexPoint.length - 1; v >= 0; v--) first[input.vertexPoint[v] as number] = v;
        return first;
      },
    });
    if (typeof pointKeys === "string") problems.push({ severity: "warning", message: `points: ${pointKeys}` });
    const pointOrder = ordered(typeof pointKeys === "string" ? undefined : pointKeys, input.points.count, toggleParm(parms, "pointrev", false));
    if (pointOrder !== undefined) geometry = reorderPoints(geometry, pointOrder);

    const sorted = geometry;
    const primKeys = keysFor(menuToken(parms, primKeyParm), sorted.primitives.count, centroids(sorted), {
      seed: numberParm(parms, "primseed", 0),
      direction: vectorParm(parms, "primdir", 0),
      attribute: () => numericValues(sorted, "primitive", stringParm(parms, "primattrib", "")),
    });
    if (typeof primKeys === "string") problems.push({ severity: "warning", message: `primitives: ${primKeys}` });
    const primOrder = ordered(typeof primKeys === "string" ? undefined : primKeys, sorted.primitives.count, toggleParm(parms, "primrev", false));
    if (primOrder !== undefined) geometry = reorderPrimitives(geometry, primOrder);
    return { geometry, problems, log: [] };
  },
};

// Sphere: a UV sphere of quads with triangles at the poles (Polygon Mesh, the
// default), or a subdivided icosahedron of triangles (Polygon). Every face faces out.
import type { Geometry } from "../geometry/index.js";
import { cleanResult, menuToken, numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { addPoint, axisOrientParm, countParm, shapeBuilder, shapeGeometry, turnForAxis, type ShapeBuilder } from "./shapes.js";

const typeParm: ParmDeclaration = {
  name: "type",
  label: "Primitive Type",
  kind: "menu",
  default: "polymesh",
  menu: [
    { token: "polymesh", label: "Polygon Mesh" },
    { token: "poly", label: "Polygon" },
  ],
  help: "Polygon Mesh: rings of quads, triangles at the poles (Rows, Columns). Polygon: a subdivided icosahedron, all triangles (Frequency).",
};

export const sphereDeclaration: OperationDeclaration = {
  name: "sphere",
  label: "Sphere",
  description: "Creates a polygon sphere: a UV sphere of quads, or a subdivided icosahedron of triangles.",
  aliases: ["ball"],
  inputs: [],
  parms: [
    typeParm,
    ...vectorParms("rad", "Radius", 1, "The radius along each world axis: unequal radii make an ellipsoid.", [0, 10]),
    ...vectorParms("t", "Center", 0, "Where the middle of the sphere is."),
    axisOrientParm,
    { name: "freq", label: "Frequency", kind: "int", default: 2, range: [1, 20], help: "Polygon only: each icosahedron edge is cut into this many parts; 20 × Frequency² triangles." },
    { name: "rows", label: "Rows", kind: "int", default: 13, range: [3, 100], help: "Polygon Mesh only: rings from pole to pole, the poles included; at least 3." },
    { name: "cols", label: "Columns", kind: "int", default: 24, range: [3, 100], help: "Polygon Mesh only: points around each ring; at least 3." },
  ],
};

/** Beyond these the page would stall. */
const MAX_COUNT = 2000;
const MAX_FREQUENCY = 200;

export const sphere: Operation = {
  declaration: sphereDeclaration,
  run(_inputs, parms) {
    const radius = vectorParm(parms, "rad", 1);
    const shape =
      menuToken(parms, typeParm) === "poly"
        ? icosphere(countParm(numberParm(parms, "freq", 2), 1, MAX_FREQUENCY))
        : uvSphere(countParm(numberParm(parms, "rows", 13), 3, MAX_COUNT), countParm(numberParm(parms, "cols", 24), 3, MAX_COUNT));
    // Radius is along the world axes, whatever the orientation.
    const geometry: Geometry = shapeGeometry(shape, turnForAxis(menuToken(parms, axisOrientParm)), vectorParm(parms, "t", 0), radius);
    return cleanResult(geometry);
  },
};

/** A unit UV sphere around local Y: `rows` rings pole to pole (poles single points), `cols` points around. */
export function uvSphere(rows: number, cols: number): ShapeBuilder {
  const shape = shapeBuilder();
  const north = addPoint(shape, 0, 1, 0);
  const rings: number[][] = [];
  for (let i = 1; i < rows - 1; i++) {
    const theta = (Math.PI * i) / (rows - 1);
    const ring: number[] = [];
    for (let j = 0; j < cols; j++) {
      const phi = (2 * Math.PI * j) / cols;
      ring.push(addPoint(shape, Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)));
    }
    rings.push(ring);
  }
  const south = addPoint(shape, 0, -1, 0);
  const first = rings[0] as number[];
  const last = rings[rings.length - 1] as number[];
  for (let j = 0; j < cols; j++) {
    const k = (j + 1) % cols;
    shape.polygons.push([north, first[k] as number, first[j] as number]);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    const upper = rings[i] as number[];
    const lower = rings[i + 1] as number[];
    for (let j = 0; j < cols; j++) {
      const k = (j + 1) % cols;
      shape.polygons.push([upper[j] as number, upper[k] as number, lower[k] as number, lower[j] as number]);
    }
  }
  for (let j = 0; j < cols; j++) {
    const k = (j + 1) % cols;
    shape.polygons.push([last[j] as number, last[k] as number, south]);
  }
  return shape;
}

const T = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON_POINTS: readonly (readonly [number, number, number])[] = [
  [-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0],
  [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T],
  [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1],
];
/** Counter-clockwise seen from outside. */
const ICOSAHEDRON_FACES: readonly (readonly [number, number, number])[] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

/** A unit sphere of 20 × frequency² triangles: each icosahedron face cut into a triangular grid, pushed out to the sphere. */
export function icosphere(frequency: number): ShapeBuilder {
  const shape = shapeBuilder();
  // Points on shared edges and corners are made once: keyed by their place on the sphere.
  const made = new Map<string, number>();
  const pointAt = (x: number, y: number, z: number): number => {
    const length = Math.hypot(x, y, z);
    const nx = x / length, ny = y / length, nz = z / length;
    const key = `${nx.toFixed(9)},${ny.toFixed(9)},${nz.toFixed(9)}`;
    let index = made.get(key);
    if (index === undefined) {
      index = addPoint(shape, nx, ny, nz);
      made.set(key, index);
    }
    return index;
  };
  for (const [ia, ib, ic] of ICOSAHEDRON_FACES) {
    const a = ICOSAHEDRON_POINTS[ia] as readonly number[];
    const b = ICOSAHEDRON_POINTS[ib] as readonly number[];
    const c = ICOSAHEDRON_POINTS[ic] as readonly number[];
    // grid[i][j]: a + (b - a) i / f + (c - a) j / f, for i + j ≤ f.
    const grid: number[][] = [];
    for (let i = 0; i <= frequency; i++) {
      const row: number[] = [];
      for (let j = 0; i + j <= frequency; j++) {
        const s = i / frequency, t = j / frequency;
        row.push(pointAt(
          (a[0] as number) + ((b[0] as number) - (a[0] as number)) * s + ((c[0] as number) - (a[0] as number)) * t,
          (a[1] as number) + ((b[1] as number) - (a[1] as number)) * s + ((c[1] as number) - (a[1] as number)) * t,
          (a[2] as number) + ((b[2] as number) - (a[2] as number)) * s + ((c[2] as number) - (a[2] as number)) * t,
        ));
      }
      grid.push(row);
    }
    for (let i = 0; i < frequency; i++) {
      for (let j = 0; i + j < frequency; j++) {
        const p = grid[i]![j] as number, q = grid[i + 1]![j] as number, r = grid[i]![j + 1] as number;
        shape.polygons.push([p, q, r]);
        if (i + j + 1 < frequency) shape.polygons.push([q, grid[i + 1]![j + 1] as number, r]);
      }
    }
  }
  return shape;
}

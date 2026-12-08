// Grid: a flat rectangle of rows × columns points joined by four-sided polygons.
import { polygonGeometry } from "../geometry/index.js";
import {
  cleanResult,
  menuToken,
  numberParm,
  vectorParm,
  vectorParms,
  type Operation,
  type OperationDeclaration,
  type ParmDeclaration,
} from "./declaration.js";

const orientParm: ParmDeclaration = {
  name: "orient",
  label: "Orientation",
  kind: "menu",
  default: "zx",
  menu: [
    { token: "xy", label: "XY Plane" },
    { token: "yz", label: "YZ Plane" },
    { token: "zx", label: "ZX Plane" },
  ],
  help: "The plane the grid lies in. Its polygons face +Z, +X or +Y.",
};

export const gridDeclaration: OperationDeclaration = {
  name: "grid",
  label: "Grid",
  description:
    "Creates a flat grid of points joined by four-sided polygons. With fewer than 2 rows or columns it makes points only.",
  aliases: ["plane"],
  inputs: [],
  parms: [
    orientParm,
    { name: "sizex", label: "Size X", kind: "float", default: 10, range: [0, 50], help: "The extent along the plane's first axis (X for XY and ZX, Y for YZ)." },
    { name: "sizey", label: "Size Y", kind: "float", default: 10, range: [0, 50], help: "The extent along the plane's second axis (Y for XY, Z for YZ and ZX)." },
    ...vectorParms("t", "Center", 0, "Where the middle of the grid is."),
    { name: "rows", label: "Rows", kind: "int", default: 10, range: [1, 100], help: "Points along the second axis, at least 1." },
    { name: "cols", label: "Columns", kind: "int", default: 10, range: [1, 100], help: "Points along the first axis, at least 1." },
  ],
};

/** Largest grid we build, rows × columns: beyond it the page would stall. */
const MAX_POINTS = 4_000_000;

/** For each orientation: the world axis of the first and second plane axis, and whether quads wind a-d-c-b to face the normal. */
const PLANES: Readonly<Record<string, { a: 0 | 1 | 2; b: 0 | 1 | 2; flip: boolean }>> = {
  xy: { a: 0, b: 1, flip: true },
  yz: { a: 1, b: 2, flip: true },
  zx: { a: 0, b: 2, flip: false },
};

export const grid: Operation = {
  declaration: gridDeclaration,
  run(_inputs, parms) {
    const plane = PLANES[menuToken(parms, orientParm)] ?? { a: 0, b: 2, flip: false };
    let cols = Math.max(1, Math.floor(numberParm(parms, "cols", 10)));
    let rows = Math.max(1, Math.floor(numberParm(parms, "rows", 10)));
    const problems = [];
    if (rows * cols > MAX_POINTS) {
      problems.push({ severity: "warning" as const, message: `${rows} × ${cols} points is too many; limited to ${MAX_POINTS}` });
      const shrink = Math.sqrt(MAX_POINTS / (rows * cols));
      rows = Math.max(1, Math.floor(rows * shrink));
      cols = Math.max(1, Math.floor(cols * shrink));
    }
    const sizeA = numberParm(parms, "sizex", 10);
    const sizeB = numberParm(parms, "sizey", 10);
    const center = vectorParm(parms, "t", 0);

    const positions = new Float32Array(rows * cols * 3);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const at = (row * cols + col) * 3;
        positions[at] = center[0];
        positions[at + 1] = center[1];
        positions[at + 2] = center[2];
        positions[at + plane.a] = center[plane.a] + (cols === 1 ? 0 : sizeA * (col / (cols - 1) - 0.5));
        positions[at + plane.b] = center[plane.b] + (rows === 1 ? 0 : sizeB * (row / (rows - 1) - 0.5));
      }
    }

    const quads = rows > 1 && cols > 1 ? (rows - 1) * (cols - 1) : 0;
    const vertexPoint = new Int32Array(quads * 4);
    const primStart = new Int32Array(quads + 1);
    let v = 0;
    let prim = 0;
    for (let row = 0; quads > 0 && row < rows - 1; row++) {
      for (let col = 0; col < cols - 1; col++) {
        const a = row * cols + col;
        const b = a + cols;
        const c = b + 1;
        const d = a + 1;
        const corners = plane.flip ? [a, d, c, b] : [a, b, c, d];
        for (const corner of corners) vertexPoint[v++] = corner;
        primStart[++prim] = v;
      }
    }
    return { geometry: polygonGeometry(positions, vertexPoint, primStart), problems, log: [] };
  },
};

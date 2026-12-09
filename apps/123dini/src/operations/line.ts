// Line: points evenly spaced along a direction, joined by one open polyline (ADR 0014).
import { polygonGeometry } from "../geometry/index.js";
import { numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

/** Largest number of points we build: beyond it the page would stall. */
const MAX_POINTS = 4_000_000;

/** Direction X, Y, Z, defaulting to +Y as in Houdini. */
const directionParms: ParmDeclaration[] = vectorParms("dir", "Direction", 0, "The way the line runs from its origin; only its direction counts, not its length.", [-1, 1]).map(
  (parm) => (parm.name === "diry" ? { ...parm, default: 1 } : parm),
);

export const lineDeclaration: OperationDeclaration = {
  name: "line",
  label: "Line",
  description: "Creates a straight open polyline: points evenly spaced from an origin along a direction.",
  aliases: ["polyline"],
  inputs: [],
  parms: [
    ...vectorParms("origin", "Origin", 0, "Where the line starts."),
    ...directionParms,
    { name: "dist", label: "Length", kind: "float", default: 1, range: [0, 10], help: "The distance from the first point to the last." },
    { name: "points", label: "Points", kind: "int", default: 2, range: [1, 100], help: "How many points, at least 1; with one there is only the origin." },
  ],
};

export const line: Operation = {
  declaration: lineDeclaration,
  run(_inputs, parms) {
    const problems = [];
    let count = Math.max(1, Math.floor(numberParm(parms, "points", 2)));
    if (count > MAX_POINTS) {
      problems.push({ severity: "warning" as const, message: `${count} points is too many; limited to ${MAX_POINTS}` });
      count = MAX_POINTS;
    }
    const origin = vectorParm(parms, "origin", 0);
    const raw = [numberParm(parms, "dirx", 0), numberParm(parms, "diry", 1), numberParm(parms, "dirz", 0)];
    const norm = Math.hypot(raw[0] as number, raw[1] as number, raw[2] as number);
    if (norm === 0) problems.push({ severity: "warning" as const, message: "the direction is zero: every point is at the origin" });
    const length = numberParm(parms, "dist", 1);
    const step = count === 1 || norm === 0 ? 0 : length / norm / (count - 1);

    const positions = new Float32Array(count * 3);
    const vertexPoint = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) positions[i * 3 + k] = (origin[k] as number) + (raw[k] as number) * step * i;
      vertexPoint[i] = i;
    }
    const geometry = polygonGeometry(positions, vertexPoint, Int32Array.from([0, count]), new Uint8Array(1));
    return { geometry, problems, log: [] };
  },
};

// Curve: a polyline through points typed as text, open or closed (ADR 0014). Drawing
// the points in the viewport comes later and will write the same parm.
import { polygonGeometry } from "../geometry/index.js";
import { stringParm, toggleParm, type Operation, type OperationDeclaration, type OperationProblem } from "./declaration.js";

export const curveDeclaration: OperationDeclaration = {
  name: "curve",
  label: "Curve",
  description: "Creates one polyline through the points listed in Coordinates, open unless Close is on.",
  inputs: [],
  parms: [
    {
      name: "coords",
      label: "Coordinates",
      kind: "string",
      default: "0,0,0 1,0,0 1,0,1",
      help: "The points, separated by spaces, each as x,y,z (missing components are 0), e.g. 0,0,0 1,0,0 1,1,0.",
    },
    { name: "close", label: "Close", kind: "toggle", default: false, help: "Join the last point back to the first: a closed polygon instead of an open polyline." },
  ],
};

/** The points of a Coordinates parm, `xyz` each, and a problem per entry that is not numbers. */
export function parseCoords(text: string): { readonly positions: number[]; readonly problems: OperationProblem[] } {
  const positions: number[] = [];
  const problems: OperationProblem[] = [];
  for (const entry of text.trim().split(/\s+/)) {
    if (entry === "") continue;
    const parts = entry.split(",");
    const numbers = parts.map((part) => (part.trim() === "" ? 0 : Number(part)));
    if (parts.length > 3 || numbers.some((n) => !Number.isFinite(n))) {
      problems.push({ severity: "warning", message: `"${entry}" is not a point x,y,z; skipped` });
      continue;
    }
    positions.push(numbers[0] ?? 0, numbers[1] ?? 0, numbers[2] ?? 0);
  }
  return { positions, problems };
}

export const curve: Operation = {
  declaration: curveDeclaration,
  run(_inputs, parms) {
    const { positions, problems } = parseCoords(stringParm(parms, "coords", ""));
    const count = positions.length / 3;
    const vertexPoint = new Int32Array(count);
    for (let i = 0; i < count; i++) vertexPoint[i] = i;
    // No points: no primitive either.
    const primStart = count === 0 ? new Int32Array(1) : Int32Array.from([0, count]);
    const primClosed = count === 0 ? new Uint8Array(0) : Uint8Array.of(toggleParm(parms, "close", false) ? 1 : 0);
    return { geometry: polygonGeometry(new Float32Array(positions), vertexPoint, primStart, primClosed), problems, log: [] };
  },
};

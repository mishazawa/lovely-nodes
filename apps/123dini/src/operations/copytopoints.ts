// Copy to Points: one copy of the first input on every point of the second.
import {
  copyGeometry,
  emptyGeometry,
  isEveryElement,
  patternMask,
  pointInstanceMatrices,
  positions,
  translation,
  type Geometry,
  type Matrix4,
} from "../geometry/index.js";
import { stringParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";

/** Most points a result may have: beyond it the page would stall. */
const MAX_POINTS = 20_000_000;

export const copyToPointsDeclaration: OperationDeclaration = {
  name: "copytopoints",
  label: "Copy to Points",
  description:
    "Puts a copy of the first input on every point of the second. Copies are scaled by the target points' pscale and scale, turned by orient or by N and up, and moved to P.",
  aliases: ["copy", "instance", "scatter copies"],
  inputs: [
    { label: "Geometry to Copy", required: true },
    { label: "Target Points", required: true },
  ],
  parms: [
    {
      name: "targetgroup",
      label: "Target Points",
      kind: "string",
      default: "",
      help: "Which points of the second input get a copy: point group names, globs, numbers and ranges, `^` to exclude. Empty: every point.",
    },
    {
      name: "transform",
      label: "Transform Using Target Point Orientations",
      kind: "toggle",
      default: true,
      help: "On: copies are scaled and turned by pscale, scale, orient, N and up. Off: copies are only moved to P.",
    },
  ],
};

export const copyToPoints: Operation = {
  declaration: copyToPointsDeclaration,
  run(inputs, parms) {
    const source = inputs[0];
    const target = inputs[1];
    if (source === undefined || target === undefined) {
      return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "both inputs must be connected" }], log: [] };
    }
    let matrices = toggleParm(parms, "transform", true) ? pointInstanceMatrices(target) : positionsOnly(target);
    const targetGroup = stringParm(parms, "targetgroup", "");
    if (!isEveryElement(targetGroup)) {
      const mask = patternMask(target.points, targetGroup);
      matrices = matrices.filter((_, point) => mask[point] === 1);
    }
    const problems = [];
    if (source.points.count * matrices.length > MAX_POINTS) {
      const fit = Math.floor(MAX_POINTS / Math.max(1, source.points.count));
      problems.push({ severity: "warning" as const, message: `${matrices.length} copies would be too many points; only the first ${fit} are made` });
      matrices = matrices.slice(0, fit);
    }
    return { geometry: copyGeometry(source, matrices), problems, log: [] };
  },
};

/** One translation to each point of `target`: copies moved to P, not scaled or turned. */
function positionsOnly(target: Geometry): Matrix4[] {
  const p = positions(target).values;
  const matrices: Matrix4[] = [];
  for (let point = 0; point < target.points.count; point++) {
    matrices.push(translation([p[point * 3] as number, p[point * 3 + 1] as number, p[point * 3 + 2] as number]));
  }
  return matrices;
}

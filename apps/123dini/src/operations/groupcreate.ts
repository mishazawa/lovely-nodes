// Group: makes a point, primitive or edge group from the elements that pass every
// enabled test: a base pattern, a bounding box, a facing direction, a snippet
// expression; for edges (ADR 0015) a pattern, a box and the angle between faces.
// Combines with a group of that name already there (replace, union, intersect,
// subtract).
import {
  edgeAngles,
  edgePatternMask,
  emptyGeometry,
  geometryEdges,
  maskedPairs,
  withEdgeGroup,
  groupTableOf,
  isEveryElement,
  patternMask,
  pointNormals,
  positions,
  primitiveNormals,
  withGroup,
  type Geometry,
} from "../geometry/index.js";
import { compileSnippet, runSnippet } from "../snippet/index.js";
import {
  menuToken,
  numberParm,
  stringParm,
  toggleParm,
  vectorParm,
  vectorParms,
  type Operation,
  type OperationDeclaration,
  type OperationProblem,
  type OperationResult,
  type Parms,
  type ParmDeclaration,
} from "./declaration.js";

const typeParm: ParmDeclaration = {
  name: "grouptype",
  label: "Group Type",
  kind: "menu",
  default: "prims",
  menu: [
    { token: "points", label: "Points" },
    { token: "prims", label: "Primitives" },
    { token: "edges", label: "Edges" },
  ],
  help: "Whether the new group holds points, primitives or edges (pairs of points joined by a primitive).",
};

const mergeParm: ParmDeclaration = {
  name: "mergeop",
  label: "Initial Merge",
  kind: "menu",
  default: "replace",
  menu: [
    { token: "replace", label: "Replace Existing" },
    { token: "union", label: "Union with Existing" },
    { token: "intersect", label: "Intersect with Existing" },
    { token: "subtract", label: "Subtract from Existing" },
  ],
  help: "What to do with a group of the same name already on the input.",
};

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const groupCreateDeclaration: OperationDeclaration = {
  name: "groupcreate",
  selector: { parm: "basegroup", classes: ["primitive", "point", "edge"], typeParm: "grouptype" },
  label: "Group",
  description:
    "Makes a point, primitive or edge group from the elements that pass every enabled test: a pattern, a bounding box, a facing direction, an expression, the angle at an edge.",
  aliases: ["group", "group create", "select"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    { name: "groupname", label: "Group Name", kind: "string", default: "group1", help: "The group to make: letters, digits and underscores, not starting with a digit." },
    typeParm,
    mergeParm,
    { name: "groupbase", label: "Base Group", kind: "toggle", default: true, help: "Test the elements against a pattern." },
    {
      name: "basegroup",
      label: "Base Pattern",
      kind: "string",
      default: "",
      help: "Group names, globs, numbers and ranges, `^` to exclude; for edges `p3-7` and paths `p0-1-2`. Empty: every element.",
      groupMenu: true,
    },
    { name: "groupbounding", label: "Keep in Bounding Box", kind: "toggle", default: false, help: "Keep points inside the box, or primitives with every point inside." },
    ...vectorParms("size", "Box Size", 1, "The box's size along each axis.", [0, 10]),
    ...vectorParms("t", "Box Center", 0, "The box's center."),
    { name: "groupnormal", label: "Keep by Normal", kind: "toggle", default: false, help: "Keep elements facing within the spread angle of a direction." },
    ...vectorParms("dir", "Direction", 0, "The direction elements should face.", [-1, 1]).map((parm) =>
      parm.name === "diry" ? { ...parm, default: 1 } : parm,
    ),
    { name: "angle", label: "Spread Angle", kind: "float", default: 20, range: [0, 180], help: "Degrees an element's normal may turn away from Direction." },
    { name: "groupedgeangle", label: "Keep by Edge Angle", kind: "toggle", default: false, help: "Edges only: keep edges where the two faces sharing them meet at an angle in the range (0 where they lie flat)." },
    { name: "minedgeangle", label: "Min Edge Angle", kind: "float", default: 20, range: [0, 180], help: "The smallest angle, in degrees, between the faces' normals." },
    { name: "maxedgeangle", label: "Max Edge Angle", kind: "float", default: 180, range: [0, 180], help: "The largest angle, in degrees, between the faces' normals." },
    { name: "groupexpression", label: "Keep by Expression", kind: "toggle", default: false, help: "Keep elements for which the expression is non-zero." },
    {
      name: "expression",
      label: "Expression",
      kind: "string",
      default: "@P.y > 0",
      help: "A snippet expression evaluated for each element, as in an Attribute Wrangle running over the group's class (`@P`, `@ptnum`, `@primnum`, …).",
    },
  ],
};

export const groupCreate: Operation = {
  declaration: groupCreateDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) {
      return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    }
    const name = stringParm(parms, "groupname", "group1").trim();
    if (!NAME.test(name)) {
      return { geometry: input, problems: [{ severity: "error", message: `"${name}" is not a group name: use letters, digits and underscores, not starting with a digit` }], log: [] };
    }
    if (menuToken(parms, typeParm) === "edges") return edgeGroup(input, name, parms);
    const elementClass = menuToken(parms, typeParm) === "points" ? "point" : "primitive";
    const count = groupTableOf(input, elementClass).count;
    const tests: Uint8Array[] = [];

    if (toggleParm(parms, "groupbase", true)) {
      const pattern = stringParm(parms, "basegroup", "");
      if (!isEveryElement(pattern)) tests.push(patternMask(groupTableOf(input, elementClass), pattern));
    }
    if (toggleParm(parms, "groupbounding", false)) {
      tests.push(insideBox(input, elementClass, vectorParm(parms, "t", 0), vectorParm(parms, "size", 1)));
    }
    if (toggleParm(parms, "groupnormal", false)) {
      tests.push(facing(input, elementClass, vectorParm(parms, "dir", 0), numberParm(parms, "angle", 20)));
    }
    if (toggleParm(parms, "groupexpression", false)) {
      const result = byExpression(input, elementClass, stringParm(parms, "expression", ""));
      if (result.ok) tests.push(result.mask);
      else return { geometry: input, problems: result.problems, log: [] };
    }

    // No enabled test (only an empty base pattern) keeps every element.
    const membership = new Uint8Array(count).fill(1);
    for (const test of tests) for (let row = 0; row < count; row++) if (test[row] !== 1) membership[row] = 0;

    const existing = groupTableOf(input, elementClass).groups.get(name);
    const merged = mergeWith(existing, membership, menuToken(parms, mergeParm));
    return { geometry: withGroup(input, elementClass, name, merged), problems: [], log: [] };
  },
};

/** The edge group: the edges passing the pattern, box and angle tests, merged with one of that name. */
function edgeGroup(input: Geometry, name: string, parms: Parms): OperationResult {
  const edges = geometryEdges(input);
  const count = edges.length / 2;
  const tests: Uint8Array[] = [];
  const problems: OperationProblem[] = [];
  if (toggleParm(parms, "groupbase", true)) {
    const pattern = stringParm(parms, "basegroup", "");
    if (!isEveryElement(pattern)) tests.push(edgePatternMask(input, pattern));
  }
  if (toggleParm(parms, "groupbounding", false)) {
    const inside = insideBox(input, "point", vectorParm(parms, "t", 0), vectorParm(parms, "size", 1));
    tests.push(Uint8Array.from({ length: count }, (_, e) => (inside[edges[e * 2] as number] === 1 && inside[edges[e * 2 + 1] as number] === 1 ? 1 : 0)));
  }
  if (toggleParm(parms, "groupedgeangle", false)) {
    const angles = edgeAngles(input);
    const low = numberParm(parms, "minedgeangle", 20) - 1e-6;
    const high = numberParm(parms, "maxedgeangle", 180) + 1e-6;
    tests.push(Uint8Array.from(angles, (angle) => (angle >= low && angle <= high ? 1 : 0)));
  }
  if (toggleParm(parms, "groupnormal", false)) problems.push({ severity: "warning", message: "Keep by Normal does not apply to edges" });
  if (toggleParm(parms, "groupexpression", false)) problems.push({ severity: "warning", message: "Keep by Expression does not apply to edges" });
  const membership = new Uint8Array(count).fill(1);
  for (const test of tests) for (let e = 0; e < count; e++) if (test[e] !== 1) membership[e] = 0;
  const existing = input.edgeGroups.has(name) ? edgePatternMask(input, name) : undefined;
  const merged = mergeWith(existing, membership, menuToken(parms, mergeParm));
  return { geometry: withEdgeGroup(input, name, maskedPairs(edges, merged)), problems, log: [] };
}

function mergeWith(existing: Uint8Array | undefined, created: Uint8Array, op: string): Uint8Array {
  if (existing === undefined || op === "replace") return created;
  const out = new Uint8Array(created.length);
  for (let row = 0; row < out.length; row++) {
    const a = existing[row] === 1;
    const b = created[row] === 1;
    out[row] = (op === "union" ? a || b : op === "intersect" ? a && b : a && !b) ? 1 : 0;
  }
  return out;
}

function insideBox(geometry: Geometry, elementClass: "point" | "primitive", center: readonly number[], size: readonly number[]): Uint8Array {
  const p = positions(geometry).values;
  const inside = new Uint8Array(geometry.points.count);
  for (let point = 0; point < inside.length; point++) {
    let ok = true;
    for (let axis = 0; axis < 3 && ok; axis++) {
      const offset = (p[point * 3 + axis] as number) - (center[axis] as number);
      ok = Math.abs(offset) <= Math.abs(size[axis] as number) / 2;
    }
    inside[point] = ok ? 1 : 0;
  }
  if (elementClass === "point") return inside;
  const { primStart, vertexPoint } = geometry;
  const prims = new Uint8Array(geometry.primitives.count);
  for (let prim = 0; prim < prims.length; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    let all = end > start;
    for (let v = start; v < end && all; v++) all = inside[vertexPoint[v] as number] === 1;
    prims[prim] = all ? 1 : 0;
  }
  return prims;
}

function facing(geometry: Geometry, elementClass: "point" | "primitive", direction: readonly number[], angle: number): Uint8Array {
  const normals = elementClass === "point" ? pointNormals(geometry) : primitiveNormals(geometry);
  const length = Math.hypot(direction[0] as number, direction[1] as number, direction[2] as number);
  const count = normals.length / 3;
  const out = new Uint8Array(count);
  if (length === 0) return out;
  const dx = (direction[0] as number) / length;
  const dy = (direction[1] as number) / length;
  const dz = (direction[2] as number) / length;
  const minCos = Math.cos((Math.min(Math.max(angle, 0), 180) * Math.PI) / 180);
  for (let row = 0; row < count; row++) {
    const nx = normals[row * 3] as number;
    const ny = normals[row * 3 + 1] as number;
    const nz = normals[row * 3 + 2] as number;
    const nl = Math.hypot(nx, ny, nz);
    if (nl === 0) continue;
    out[row] = (nx * dx + ny * dy + nz * dz) / nl >= minCos - 1e-6 ? 1 : 0;
  }
  return out;
}

const SCRATCH = "__groupexpression";

/** Runs `@group_<scratch> = (expression) != 0;` over the class and reads the group back. */
function byExpression(
  geometry: Geometry,
  elementClass: "point" | "primitive",
  expression: string,
): { readonly ok: true; readonly mask: Uint8Array } | { readonly ok: false; readonly problems: OperationProblem[] } {
  if (expression.trim() === "") return { ok: false, problems: [{ severity: "error", message: "the expression is empty" }] };
  const compiled = compileSnippet(`i@group_${SCRATCH} = (${expression}) != 0;`);
  const fail = (messages: readonly string[]) => ({
    ok: false as const,
    problems: messages.map((message) => ({ severity: "error" as const, message: `Expression: ${message}` })),
  });
  if (!compiled.ok) return fail(compiled.problems.filter((p) => p.severity === "error").map((p) => p.message));
  const ran = runSnippet(compiled.program, { inputs: [geometry], runOver: elementClass });
  const errors = ran.problems.filter((p) => p.severity === "error");
  if (errors.length > 0) return fail(errors.map((p) => p.message));
  const mask = groupTableOf(ran.geometry, elementClass).groups.get(SCRATCH);
  return mask === undefined ? fail(["it gave no result"]) : { ok: true, mask };
}

// For-Each loops as Houdini builds them (ADR 0021): a Block Begin and a Block End
// around the loop's body, and any number of Block Metadata nodes. Begin and metadata
// name their end with Block Path (lovely-nodes blocks, its ADR 0030). The cook runs
// the body once per iteration (src/cook/cook.ts); this file holds the declarations and
// the pure parts: the pieces and values of the iterations, the metadata geometry, and
// how the results are gathered.
import {
  emptyGeometry,
  geometryFromArrays,
  getAttribute,
  mergeGeometries,
  removeElements,
  type Geometry,
} from "../geometry/index.js";
import { menuToken, numberParm, stringParm, toggleParm, type Operation, type OperationDeclaration, type OperationProblem, type ParmDeclaration, type Parms } from "./declaration.js";

const blockPathParm: ParmDeclaration = {
  name: "blockpath",
  label: "Block Path",
  kind: "node",
  default: "",
  help: "The Block End this node belongs to, a path from this node (`../foreach_end1`).",
};

const BEGIN_METHOD: ParmDeclaration = {
  name: "method",
  label: "Method",
  kind: "menu",
  default: "feedback",
  menu: [
    { token: "feedback", label: "Fetch Feedback" },
    { token: "piece", label: "Fetch Piece or Point" },
    { token: "input", label: "Fetch Input" },
  ],
  help: "What the body gets each iteration: the last iteration's result (the input on the first), the piece of this iteration, or the input unchanged.",
};

export const blockBeginDeclaration: OperationDeclaration = {
  name: "block_begin",
  label: "Block Begin",
  description: "Starts a For-Each loop: gives the loop's body its geometry for each iteration, as Method says. Pairs with the Block End that Block Path names.",
  aliases: ["foreach", "for each", "loop", "begin"],
  inputs: [{ label: "Geometry", required: false, help: "What the loop starts from, and what it splits into pieces when the Block End has no Pieces input." }],
  parms: [blockPathParm, BEGIN_METHOD],
  block: { role: "begin", link: "blockpath" },
};

export const blockMetaDeclaration: OperationDeclaration = {
  name: "block_meta",
  label: "Block Metadata",
  description:
    "The loop's iteration as detail attributes: iteration, numiterations, value and ivalue. Wire it into a wrangle (detail(1, \"iteration\")) or read it in a parm expression (detail(\"../foreach_count1\", \"iteration\", 0)).",
  aliases: ["foreach count", "metadata", "iteration"],
  inputs: [],
  parms: [blockPathParm],
  block: { role: "meta", link: "blockpath" },
};

const ITERATION_METHOD: ParmDeclaration = {
  name: "itermethod",
  label: "Iteration Method",
  kind: "menu",
  default: "pieces",
  menu: [
    { token: "pieces", label: "By Pieces or Points" },
    { token: "count", label: "By Count" },
  ],
  help: "Once per piece of the geometry, or a fixed number of times.",
};

const GATHER_METHOD: ParmDeclaration = {
  name: "method",
  label: "Gather Method",
  kind: "menu",
  default: "feedback",
  menu: [
    { token: "feedback", label: "Feedback Each Iteration" },
    { token: "merge", label: "Merge Each Iteration" },
  ],
  help: "Output the last iteration's result, or every iteration's result merged together.",
};

const PIECE_ELEMENTS: ParmDeclaration = {
  name: "class",
  label: "Piece Elements",
  kind: "menu",
  default: "primitive",
  menu: [
    { token: "primitive", label: "Primitives" },
    { token: "point", label: "Points" },
  ],
  help: "What a piece is made of: primitives (with their points) or single points.",
};

export const blockEndDeclaration: OperationDeclaration = {
  name: "block_end",
  label: "Block End",
  description:
    "Ends a For-Each loop: runs the body between its Block Begin and itself once per iteration, by pieces of the geometry or a number of times, and outputs the last result or all of them merged.",
  aliases: ["foreach", "for each", "loop", "end"],
  inputs: [
    { label: "Body", required: true, help: "The end of the loop's body: its result for one iteration." },
    { label: "Pieces", required: false, help: "The geometry to split into pieces; unwired, the Block Begin's input." },
  ],
  parms: [
    ITERATION_METHOD,
    GATHER_METHOD,
    PIECE_ELEMENTS,
    { name: "useattrib", label: "Use Piece Attribute", kind: "toggle", default: false, help: "On: elements with the same value of Piece Attribute are one piece. Off: every element is a piece of its own." },
    { name: "attrib", label: "Piece Attribute", kind: "string", default: "name", help: "The int or string attribute (of the Piece Elements) whose values make the pieces." },
    { name: "iterations", label: "Iterations", kind: "int", default: 10, range: [1, 50], help: "By Count: how many times the body runs." },
    { name: "startvalue", label: "Start Value", kind: "float", default: 0, range: [0, 10], help: "By Count: the metadata value of the first iteration." },
    { name: "increment", label: "Increment", kind: "float", default: 1, range: [0, 10], help: "By Count: how much the metadata value grows each iteration." },
    { name: "dosinglepass", label: "Single Pass", kind: "toggle", default: false, help: "Run only one iteration, Single Pass Offset, to look at it alone." },
    { name: "singlepass", label: "Single Pass Offset", kind: "int", default: 0, range: [0, 10], help: "The iteration Single Pass runs, from 0." },
  ],
  block: { role: "end" },
};

/** Begin, metadata and end compute nothing alone: the cook runs blocks. Unlinked, they pass their input on. */
function passThrough(declaration: OperationDeclaration): Operation {
  return { declaration, run: (inputs) => ({ geometry: inputs[0] ?? emptyGeometry(), problems: [], log: [] }) };
}

export const blockBegin = passThrough(blockBeginDeclaration);
export const blockMeta = passThrough(blockMetaDeclaration);
export const blockEnd = passThrough(blockEndDeclaration);

/** What Block Begin's Method gives the body. */
export type BeginMethod = "feedback" | "piece" | "input";

export function beginMethod(parms: Parms): BeginMethod {
  return menuToken(parms, BEGIN_METHOD) as BeginMethod;
}

/** A piece's metadata value: the piece attribute's value, the element's number, or By Count's value. */
export type LoopValue = number | string;

/** The iterations of a loop, computed once from the end's parms and the geometry it splits. */
export type LoopPlan = {
  readonly count: number;
  /** One geometry per iteration (By Pieces), or undefined: every iteration gets the whole geometry (By Count). */
  readonly pieces: readonly Geometry[] | undefined;
  readonly values: readonly LoopValue[];
  /** The iterations that run, in order: all of them, or Single Pass's one. */
  readonly run: readonly number[];
  readonly problems: readonly OperationProblem[];
};

/** The loop's iterations for the end's parms, splitting `source` when it goes by pieces. */
export function loopPlan(parms: Parms, source: Geometry): LoopPlan {
  const problems: OperationProblem[] = [];
  let count: number;
  let pieces: Geometry[] | undefined;
  let values: LoopValue[];
  if (menuToken(parms, ITERATION_METHOD) === "count") {
    count = Math.max(0, Math.trunc(numberParm(parms, "iterations", 10)));
    const start = numberParm(parms, "startvalue", 0);
    const step = numberParm(parms, "increment", 1);
    values = Array.from({ length: count }, (_, i) => start + i * step);
  } else {
    const elementClass = menuToken(parms, PIECE_ELEMENTS) as "primitive" | "point";
    const name = toggleParm(parms, "useattrib", false) ? stringParm(parms, "attrib", "name") : undefined;
    const split = splitPieces(source, elementClass, name);
    if (split.problem !== undefined) problems.push({ severity: "error", message: split.problem });
    pieces = split.pieces;
    values = split.values;
    count = pieces.length;
  }
  let run = Array.from({ length: count }, (_, i) => i);
  if (toggleParm(parms, "dosinglepass", false)) {
    const offset = Math.trunc(numberParm(parms, "singlepass", 0));
    run = offset >= 0 && offset < count ? [offset] : [];
    if (run.length === 0 && count > 0) problems.push({ severity: "warning", message: `Single Pass Offset ${offset} is not an iteration (0 to ${count - 1})` });
  }
  return { count, pieces, values, run, problems };
}

/**
 * `geometry` split into pieces: elements with one value of the attribute together, in
 * the order the values first appear, or each element alone when `attribute` is
 * undefined. A primitive piece keeps the points its primitives use; a point piece is
 * the point alone.
 */
export function splitPieces(
  geometry: Geometry,
  elementClass: "primitive" | "point",
  attribute: string | undefined,
): { readonly pieces: Geometry[]; readonly values: LoopValue[]; readonly problem?: string } {
  const count = elementClass === "primitive" ? geometry.primitives.count : geometry.points.count;
  const groups = new Map<LoopValue, number[]>();
  if (attribute === undefined) {
    for (let element = 0; element < count; element++) groups.set(element, [element]);
  } else {
    const found = getAttribute(geometry, elementClass, attribute);
    if (found === undefined) return { pieces: [], values: [], problem: `there is no ${elementClass} attribute '${attribute}'` };
    for (let element = 0; element < count; element++) {
      const value: LoopValue =
        found.type === "string" ? (found.strings[found.indices[element] as number] ?? "") : (found.values[element * found.size] as number);
      const members = groups.get(value);
      if (members === undefined) groups.set(value, [element]);
      else members.push(element);
    }
  }
  const pieces: Geometry[] = [];
  for (const members of groups.values()) pieces.push(elementClass === "primitive" ? primitivesPiece(geometry, members) : pointsPiece(geometry, members));
  return { pieces, values: [...groups.keys()] };
}

/** Only these primitives and the points they use. */
function primitivesPiece(geometry: Geometry, kept: readonly number[]): Geometry {
  const { primStart, vertexPoint } = geometry;
  const primitives = new Uint8Array(geometry.primitives.count).fill(1);
  const points = new Uint8Array(geometry.points.count).fill(1);
  for (const prim of kept) {
    primitives[prim] = 0;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) points[vertexPoint[v] as number] = 0;
  }
  return removeElements(geometry, { primitives, points });
}

/** Only these points, with no primitives. */
function pointsPiece(geometry: Geometry, kept: readonly number[]): Geometry {
  const points = new Uint8Array(geometry.points.count).fill(1);
  for (const point of kept) points[point] = 0;
  return removeElements(geometry, { primitives: new Uint8Array(geometry.primitives.count).fill(1), points });
}

/** Block Metadata's output: no elements, the iteration as detail attributes (`value` a string when the pieces are named by strings). */
export function metadataGeometry(iteration: number, count: number, value: LoopValue): Geometry {
  return geometryFromArrays({
    points: [],
    detailAttributes: {
      iteration: { type: "int", values: [iteration] },
      numiterations: { type: "int", values: [count] },
      value: typeof value === "string" ? { type: "string", values: [value] } : { type: "float", values: [value] },
      ivalue: { type: "int", values: [typeof value === "string" ? iteration : Math.trunc(value)] },
    },
  });
}

/** The end's output from the results of the iterations that ran: the last one, or all merged; `input` when none ran and it feeds back. */
export function gatherResults(parms: Parms, results: readonly Geometry[], input: Geometry): { readonly geometry: Geometry; readonly problems: readonly OperationProblem[] } {
  if (menuToken(parms, GATHER_METHOD) === "merge") {
    const merged = mergeGeometries(results);
    return { geometry: merged.geometry, problems: merged.conflicts.map((message) => ({ severity: "warning" as const, message })) };
  }
  return { geometry: results[results.length - 1] ?? input, problems: [] };
}

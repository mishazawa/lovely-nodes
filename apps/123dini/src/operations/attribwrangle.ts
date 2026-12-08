// Attribute Wrangle: runs a snippet (the VEX-compatible snippet language, ADR 0002)
// once per element of one class of the first input. Compile and run problems come
// back as data with ranges into the snippet; on an error the output is the first
// input unchanged, as the snippet layer already does for run errors.
import { emptyGeometry, type ElementClass } from "../geometry/index.js";
import { compileSnippet, runSnippet, type SnippetProblem } from "../snippet/index.js";
import {
  menuToken,
  stringParm,
  type Operation,
  type OperationDeclaration,
  type OperationProblem,
  type ParmDeclaration,
} from "./declaration.js";

/** Menu token → the element class the snippet runs over. */
const RUN_OVER: Readonly<Record<string, ElementClass>> = {
  detail: "detail",
  primitives: "primitive",
  points: "point",
  vertices: "vertex",
};

const classParm: ParmDeclaration = {
  name: "class",
  label: "Run Over",
  kind: "menu",
  default: "points",
  menu: [
    { token: "detail", label: "Detail (only once)" },
    { token: "primitives", label: "Primitives" },
    { token: "points", label: "Points" },
    { token: "vertices", label: "Vertices" },
  ],
  help: "Which elements the snippet runs once for: every point, vertex or primitive of the first input, or the detail once. `@name` reads and writes that class.",
};

export const DEFAULT_WRANGLE_SNIPPET = "@P.y += 0.1;";

/**
 * Loop iterations one cook of the wrangle may take, all elements together: lower
 * than the snippet layer's default so an endless loop stops while the user waits
 * (cooks run on the main thread). See docs/ARCHITECTURE.md, "Open decisions".
 */
export const WRANGLE_LOOP_LIMIT = 10_000_000;

const snippetParm: ParmDeclaration = {
  name: "snippet",
  label: "Snippet",
  kind: "string",
  default: DEFAULT_WRANGLE_SNIPPET,
  multiline: true,
  help: "The snippet to run, in the VEX-compatible snippet language. `@P` is the current element's position, `@ptnum` its number; `ch(\"name\")` reads a parm of this node.",
};

export const attribWrangleDeclaration: OperationDeclaration = {
  name: "attribwrangle",
  label: "Attribute Wrangle",
  description:
    "Runs a snippet of VEX-compatible code over every point, vertex or primitive of the first input, or once over its detail. Reads and writes attributes with `@name`.",
  aliases: ["wrangle", "snippet"],
  inputs: [
    { label: "Input 1", required: true, help: "The geometry the snippet runs over; `@name` reads and writes it." },
    { label: "Input 2", required: false, help: "Read with `@opinput1_name`, or `point(1, …)` and the other geometry functions." },
    { label: "Input 3", required: false, help: "Read with `@opinput2_name`, or `point(2, …)` and the other geometry functions." },
    { label: "Input 4", required: false, help: "Read with `@opinput3_name`, or `point(3, …)` and the other geometry functions." },
  ],
  parms: [
    {
      name: "group",
      label: "Group",
      kind: "string",
      default: "",
      help: "Which elements of the Run Over class the snippet runs for: group names, globs, numbers and ranges, `^` to exclude. Empty: every element. The others keep their values.",
      groupMenu: true,
    },
    classParm,
    snippetParm,
  ],
};

function fromSnippet(problem: SnippetProblem): OperationProblem {
  return { severity: problem.severity, message: problem.message, range: problem.range };
}

export const attribWrangle: Operation = {
  declaration: attribWrangleDeclaration,
  run(inputs, parms) {
    const first = inputs[0];
    if (first === undefined) {
      return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the first input is not connected" }], log: [] };
    }
    const source = stringParm(parms, "snippet", DEFAULT_WRANGLE_SNIPPET);
    const compiled = compileSnippet(source);
    if (!compiled.ok) return { geometry: first, problems: compiled.problems.map(fromSnippet), log: [] };

    const runOver = RUN_OVER[menuToken(parms, classParm)] ?? "point";
    const group = stringParm(parms, "group", "");
    const ran = runSnippet(compiled.program, { inputs, runOver, parms, loopLimit: WRANGLE_LOOP_LIMIT, group });
    return {
      geometry: ran.geometry,
      problems: [...compiled.problems, ...ran.problems].map(fromSnippet),
      log: ran.log,
    };
  },
};

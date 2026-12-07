// Attribute Wrangle: runs a snippet (the VEX-compatible snippet language, ADR 0002)
// once per element of one class of the first input. Compile and run problems come
// back as data with ranges into the snippet; on an error the output is the first
// input unchanged, as the snippet layer already does for run errors.
import { emptyGeometry, type ElementClass, type Geometry } from "../geometry/index.js";
import { compileSnippet, runSnippet, type SnippetProblem } from "../snippet/index.js";
import {
  menuToken,
  stringParm,
  type Operation,
  type OperationDeclaration,
  type OperationInputs,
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

const snippetParm: ParmDeclaration = {
  name: "snippet",
  label: "VEXpression",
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
  aliases: ["wrangle", "vex", "snippet", "pointwrangle"],
  inputs: [
    { label: "Geometry to process with the wrangle", required: true },
    { label: "Second input, read with @opinput1_name", required: false },
    { label: "Third input, read with @opinput2_name", required: false },
    { label: "Fourth input, read with @opinput3_name", required: false },
  ],
  parms: [classParm, snippetParm],
};

function fromSnippet(problem: SnippetProblem): OperationProblem {
  return { severity: problem.severity, message: problem.message, range: problem.range };
}

/**
 * The inputs as the snippet runtime takes them: a list where an unconnected input
 * is a hole, so `inputs[n]` reads `undefined` and the runtime warns about it.
 */
function snippetInputs(inputs: OperationInputs, first: Geometry): Geometry[] {
  const list: Geometry[] = [first];
  for (let i = 1; i < inputs.length; i++) {
    const geometry = inputs[i];
    if (geometry !== undefined) list[i] = geometry;
  }
  return list;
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
    const ran = runSnippet(compiled.program, { inputs: snippetInputs(inputs, first), runOver, parms });
    return {
      geometry: ran.geometry,
      problems: [...compiled.problems, ...ran.problems].map(fromSnippet),
      log: ran.log,
    };
  },
};

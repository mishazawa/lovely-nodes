// The function library: every function a snippet can call beyond the core
// (functions-core.ts), gathered into the two tables the compiler uses.
//
// How to add a function
// 1. Find its family's file (functions-math.ts, functions-noise.ts,
//    functions-geometry.ts, or a new functions-<family>.ts listed below) and add a
//    `FunctionEntry`: the name and one `Overload` per signature of the SideFX
//    reference page that we support. An argument converts only int → float;
//    overloads that differ only by return type are chosen by the context.
// 2. `emit` gives the JS of the call from the JS of the arguments. Anything
//    longer than an operator goes into a helper in the family's
//    runtime-<family>.ts, added to HELPERS (runtime-helpers.ts) and called as
//    `h.name(…)`. Helpers are pure, never throw on bad values (they clamp or give
//    a zero), and stop a run that would grow without bound with `runLimit`.
// 3. A function that reads geometry takes `ctx.inputs`; one that changes it
//    queues an edit in `ctx.edits`, applied after every element has run
//    (runtime-geometry.ts, run.ts). Neither goes into the expression table.
//    A geometry argument is an int or a string ("opinput:1"): list the int
//    overloads and wrap them in `withStringGeometry` (functions-geometry.ts); the
//    helper takes `number | string` and resolves it with `inputGeometry`
//    (runtime-geometry.ts). `functions-attrib.ts` is the worked example.
//    One that changes an argument in place (`push(a, 1)`) marks it in
//    `Overload.refs` (ADR 0005); it goes into the snippet table only.
// 4. Tests in the same change (functions-<family>.test.ts): values on small
//    inputs through a snippet, the overloads, the edge cases, and that inputs are
//    unchanged. A behaviour the docs leave open is a test marked `// houdini-check`.
// 5. A line in CHANGELOG.md.
import { arrayEditFunctions, arrayFunctions } from "./functions-array.js";
import { CORE_FUNCTIONS } from "./functions-core.js";
import { dictEditFunctions, dictFunctions } from "./functions-dict.js";
import { functionTable, type FunctionEntry, type FunctionTable } from "./functions.js";
import { attribFunctions } from "./functions-attrib.js";
import { geometryFunctions } from "./functions-geometry.js";
import { hedgeFunctions } from "./functions-hedge.js";
import { editFunctions } from "./functions-edit.js";
import { groupFunctions } from "./functions-groups.js";
import { mathFunctions } from "./functions-math.js";
import { matrixEditFunctions, matrixFunctions } from "./functions-matrix.js";
import { noiseFunctions } from "./functions-noise.js";
import { randomFunctions } from "./functions-random.js";
import { spatialFunctions } from "./functions-spatial.js";
import { stringEditFunctions, stringFunctions } from "./functions-string.js";
import { topologyFunctions } from "./functions-topology.js";
import { vectorEditFunctions, vectorFunctions } from "./functions-vector.js";

/** Functions that need nothing but their arguments. */
const PURE: readonly FunctionEntry[] = [
  ...CORE_FUNCTIONS.values(),
  ...mathFunctions(),
  ...vectorFunctions(),
  ...noiseFunctions(),
  ...randomFunctions(),
  ...stringFunctions(),
  ...arrayFunctions(),
  ...dictFunctions(),
  ...matrixFunctions(),
];

/** Every function of a snippet. */
export const SNIPPET_FUNCTIONS: FunctionTable = functionTable([
  ...PURE,
  ...vectorEditFunctions(),
  ...stringEditFunctions(),
  ...arrayEditFunctions(),
  ...dictEditFunctions(),
  ...matrixEditFunctions(),
  ...geometryFunctions(),
  ...attribFunctions(),
  ...topologyFunctions(),
  ...hedgeFunctions(),
  ...spatialFunctions(),
  ...editFunctions(),
  ...groupFunctions(),
]);

/** Every function of a parm expression: there is no geometry to read or change. */
export const EXPRESSION_FUNCTIONS: FunctionTable = functionTable(PURE);

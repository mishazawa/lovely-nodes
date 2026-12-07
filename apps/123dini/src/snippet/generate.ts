// The code generator's entry point: a typed program → the JS body of
// `function (ctx) { setup; return function element(…) { … } }`.
//
// Setup (once per run) takes the columns and counts from `ctx`. The element
// function runs once per element of the run-over class. It loads every bound
// attribute of its element into a local (`b0`, `b1`, …) at the start, runs the
// snippet on those locals, and stores the written ones into their output columns
// at the end: reads after a write in the same element see the written value,
// reads never see other elements' writes. Element values @ptnum, @primnum,
// @vtxnum, @elemnum are its parameters, so the runtime decides them per class.
//
// Names: snippet identifiers are `v_name` (a shadowing one `v_name$1`), so they
// never clash with JS keywords or the generator's own names: `h` (helpers),
// `ctx`, `b*` (bindings), `r*`/`s*`/`w*`/`st*`/`in*`/`k*` (columns), `t*`
// (temporaries), `e_*` (element and run values).
import { generateStatements, BODY_LABEL } from "./generate-statement.js";
import type { GenerateState } from "./generate-expression.js";
import type { Helpers } from "./runtime-helpers.js";
import type { BindingInfo, BuiltinName, TypedProgram } from "./typed.js";
import { componentCount, type Type } from "./types.js";

/** One bound attribute's columns, as the runtime hands them to the program. */
export type ProgramColumn = {
  /** Values to read: per row `stride` entries (0 for a missing attribute: one row of defaults). Indices for strings. */
  readonly read: ArrayLike<number>;
  readonly stride: number;
  /** For strings: the table `read` indexes. */
  readonly strings: readonly string[] | null;
  /** The output column of a written attribute (string indices for strings), else null. */
  readonly write: Float32Array | Int32Array | null;
  /** For written strings: the index of a string in the output's table, added if new. */
  readonly intern: ((value: string) => number) | null;
};

export type ProgramContext = {
  readonly h: Helpers;
  /** printf output, one entry per call. */
  readonly log: string[];
  /** In binding order. */
  readonly columns: readonly ProgramColumn[];
  readonly numpt: number;
  readonly numprim: number;
  readonly numvtx: number;
  readonly numelem: number;
  readonly time: number;
  readonly frame: number;
  readonly timeInc: number;
};

/** Runs the snippet on one element. */
export type ElementFunction = (elemnum: number, ptnum: number, primnum: number, vtxnum: number) => void;

/** What `new Function("ctx", source)` gives. */
export type ProgramFactory = (ctx: ProgramContext) => ElementFunction;

const RUN_VALUES: readonly [BuiltinName, keyof ProgramContext][] = [
  ["numpt", "numpt"],
  ["numprim", "numprim"],
  ["numvtx", "numvtx"],
  ["numelem", "numelem"],
  ["Time", "time"],
  ["Frame", "frame"],
  ["TimeInc", "timeInc"],
];

/** The JS body of the program factory, for `new Function("ctx", body)`. */
export function generateProgram(program: TypedProgram): string {
  const g: GenerateState = { temps: 0 };
  const body = generateStatements(g, program.body, "    ");
  const temps = Array.from({ length: g.temps }, (_, i) => `t${i}`);
  return [
    '"use strict";',
    "const h = ctx.h;",
    ...program.bindings.map((_, i) => columnSetup(i)),
    ...RUN_VALUES.map(([name, key]) => `const e_${name} = ctx.${key};`),
    "return function element(e_elemnum, e_ptnum, e_primnum, e_vtxnum) {",
    ...(temps.length > 0 ? [`  let ${temps.join(", ")};`] : []),
    ...program.bindings.flatMap((binding, i) => load(binding, i)),
    `  ${BODY_LABEL}: {`,
    ...body,
    "  }",
    ...program.bindings.flatMap((binding, i) => store(binding, i)),
    "};",
  ].join("\n");
}

function columnSetup(i: number): string {
  return `const c${i} = ctx.columns[${i}], r${i} = c${i}.read, s${i} = c${i}.stride, st${i} = c${i}.strings, w${i} = c${i}.write, in${i} = c${i}.intern;`;
}

function load(binding: BindingInfo, i: number): string[] {
  const k = `k${i}`;
  const lines = [`  const ${k} = e_elemnum * s${i};`];
  const t: Type = binding.valueType;
  if (t.type === "string") return [...lines, `  let b${i} = st${i}[r${i}[${k}]];`];
  const n = componentCount(t);
  if (t.type === "int" || t.type === "float") return [...lines, `  let b${i} = r${i}[${k}];`];
  const parts = Array.from({ length: n }, (_, c) => (c === 0 ? `r${i}[${k}]` : `r${i}[${k} + ${c}]`));
  return [...lines, `  let b${i} = [${parts.join(", ")}];`];
}

function store(binding: BindingInfo, i: number): string[] {
  if (!binding.written) return [];
  const t = binding.valueType;
  if (t.type === "string") return [`  w${i}[e_elemnum] = in${i}(b${i});`];
  if (t.type === "int" || t.type === "float") return [`  w${i}[e_elemnum] = b${i};`];
  const n = componentCount(t);
  const lines = [`  const o${i} = e_elemnum * ${n};`];
  for (let c = 0; c < n; c++) lines.push(`  w${i}[o${i} + ${c}] = b${i}[${c}];`);
  return lines;
}

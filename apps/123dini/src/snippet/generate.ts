// The code generator's entry point: a typed program → the JS body of
// `function (ctx) { setup; return function element(…) { … } }`.
//
// Setup (once per run) takes the columns, parm values and counts from `ctx`. The
// element function runs once per element of the run-over class. It loads every
// binding of its element into a local (`b0`, `b1`, …) at the start, runs the
// snippet on those locals, and stores the written ones into their output columns
// at the end: reads after a write in the same element see the written value,
// reads never see other elements' writes.
//
// Which row of a column belongs to the element is decided by the runtime: a
// column says whether it is indexed by the element, its point or its primitive
// (`row`), and a stride of 0 reads the single row of a detail attribute or a
// missing attribute's default. Columns of other inputs (`@opinputN_`) may be
// shorter than the element numbers: their loads fall back to a default row the
// runtime appends after the last one.
//
// Element values @elemnum, @ptnum, @primnum, @vtxnum, @numvtx are parameters
// of the element function, so the runtime decides them per class.
//
// Names: snippet identifiers are `v_name` (a shadowing one `v_name$1`), so they
// never clash with JS keywords or the generator's own names: `h` (helpers),
// `ctx`, `f$name` and `f$Struct$method` (user functions and methods, `…$n`
// overloads; `$` is never in a snippet name), `o$f$…` (a function's written
// parameters), `z_*` (struct defaults), `b*` (bindings), `c*`/`r*`/`s*`/`q*`/`n*`/`w*`/`st*`/`in*`/`k*`/`x*`/`o*`
// (columns), `p*` (parms), `t*` (temporaries), `e_*` (element and run values),
// `loopBudget`.
import { functionReturn, generateStatements, BODY_LABEL, LOOP_BUDGET } from "./generate-statement.js";
import { generateExpression, outName, structFactory, structLiteral, type GenerateState } from "./generate-expression.js";
import type { Geometry } from "../geometry/index.js";
import type { GeometryEdits } from "./runtime-geometry.js";
import type { Helpers } from "./runtime-helpers.js";
import type { TopologyCache } from "./runtime-topology.js";
import type { PointSearch } from "./runtime-spatial.js";
import type { BindingInfo, BuiltinName, TExpr, TFunction, TStruct, TypedProgram } from "./typed.js";
import { componentCount, type Type } from "./types.js";

/** Which element number picks a column's row. */
export type RowSource = "element" | "point" | "primitive";

const ROW_CODES: Readonly<Record<RowSource, number>> = { element: 0, point: 1, primitive: 2 };

export function rowCode(source: RowSource): number {
  return ROW_CODES[source];
}

/** One binding's columns, as the runtime hands them to the program. */
export type ProgramColumn = {
  /** Values to read: per row `stride` entries; string indices for strings, 0/1 bytes for groups. */
  readonly read: ArrayLike<number>;
  /** 0 reads row 0 for every element (detail attributes, defaults). */
  readonly stride: number;
  /** `rowCode` of the element number that picks the row. */
  readonly row: number;
  /** Rows before the default row (other inputs only: a row outside 0 … count-1 reads row `count`). */
  readonly count: number;
  /** For strings: the table `read` indexes. */
  readonly strings: readonly string[] | null;
  /** The output column of a written binding (string indices for strings, bytes for groups), else null. */
  readonly write: Float32Array | Int32Array | Uint8Array | null;
  /** For written strings: the index of a string in the output's table, added if new. */
  readonly intern: ((value: string) => number) | null;
};

export type ProgramContext = {
  readonly h: Helpers;
  /** printf output, one entry per call. */
  readonly log: string[];
  /** In binding order. */
  readonly columns: readonly ProgramColumn[];
  /** In the program's parm order, converted to each parm's type. */
  readonly parmValues: readonly unknown[];
  /** The run's inputs, for the library functions that read geometry by name (`point`). */
  readonly inputs: readonly (Geometry | undefined)[];
  /** Changes to the geometry the run has queued (`addpoint`); the runtime applies them after the last element. */
  readonly edits: GeometryEdits;
  /** Topology indexes of the inputs (point lists, half-edges), built on first use and kept for the run. */
  readonly topology: TopologyCache;
  /** Search grids of the inputs' points, built on the first spatial query (`nearpoint`, `pcfind`). */
  readonly pointSearch: PointSearch;
  readonly numpt: number;
  readonly numprim: number;
  readonly numelem: number;
  readonly time: number;
  readonly frame: number;
  readonly timeInc: number;
  /** Loop iterations the whole run may take. */
  readonly loopLimit: number;
};

/** Runs the snippet on one element. */
export type ElementFunction = (elemnum: number, ptnum: number, primnum: number, vtxnum: number, numvtx: number) => void;

/** What `new Function("ctx", source)` gives. */
export type ProgramFactory = (ctx: ProgramContext) => ElementFunction;

/** A parm expression's built function: its value, from a context with no columns and no parms. */
export type ExpressionFactory = (ctx: ProgramContext) => () => unknown;

const RUN_VALUES: readonly [BuiltinName, keyof ProgramContext][] = [
  ["numpt", "numpt"],
  ["numprim", "numprim"],
  ["numelem", "numelem"],
  ["Time", "time"],
  ["Frame", "frame"],
  ["TimeInc", "timeInc"],
];

/** The JS body of the program factory, for `new Function("ctx", body)`. */
export function generateProgram(program: TypedProgram): string {
  const g: GenerateState = { temps: 0, outs: [] };
  const body = generateStatements(g, program.body, "    ");
  const temps = Array.from({ length: g.temps }, (_, i) => `t${i}`);
  return [
    '"use strict";',
    "const h = ctx.h;",
    `let ${LOOP_BUDGET} = ctx.loopLimit;`,
    ...program.bindings.map((_, i) => columnSetup(i)),
    ...program.parms.map((_, i) => `const p${i} = ctx.parmValues[${i}];`),
    ...RUN_VALUES.map(([name, key]) => `const e_${name} = ctx.${key};`),
    ...program.structs.map(structFactorySource),
    ...program.functions.flatMap(functionSource),
    "return function element(e_elemnum, e_ptnum, e_primnum, e_vtxnum, e_numvtx) {",
    ...(temps.length > 0 ? [`  let ${temps.join(", ")};`] : []),
    ...program.bindings.flatMap((binding, i) => load(binding, i)),
    `  ${BODY_LABEL}: {`,
    ...body,
    "  }",
    ...program.bindings.flatMap((binding, i) => store(binding, i)),
    "};",
  ].join("\n");
}

/**
 * The JS body of a parm expression's factory: `return function value() { return <expr>; }`.
 * The expression has no bindings, parms, functions or structs (the checker's
 * "expression" context refuses them), so the setup is only the helpers.
 */
export function generateExpressionProgram(expression: TExpr): string {
  const g: GenerateState = { temps: 0, outs: [] };
  const value = generateExpression(g, expression);
  const temps = Array.from({ length: g.temps }, (_, i) => `t${i}`);
  return [
    '"use strict";',
    "const h = ctx.h;",
    "return function value() {",
    ...(temps.length > 0 ? [`  let ${temps.join(", ")};`] : []),
    `  return ${value};`,
    "};",
  ].join("\n");
}

/** `function z_name() { return { m_a: default, … }; }`: a struct's default value, new each call. */
function structFactorySource(s: TStruct): string {
  if (s.valueType.type !== "struct") throw new Error("generate: a struct definition of a non-struct type");
  const g: GenerateState = { temps: 0, outs: [] };
  const values = s.defaults.map((value) => generateExpression(g, value));
  return `function ${structFactory(s.valueType.name)}() { return ${structLiteral(s.valueType, values)}; }`;
}

/**
 * A user function at setup level (shared by every element; functions never see
 * the element's locals or bindings), with its own temporaries, and the array
 * where it leaves its written parameters for the caller.
 */
function functionSource(f: TFunction): string[] {
  const out = outName(f.name);
  const outs = f.outs.map((index) => `${out}[${index}] = ${f.params[index] ?? "undefined"}`);
  const g: GenerateState = { temps: 0, outs };
  const body = generateStatements(g, f.body, "  ");
  const temps = Array.from({ length: g.temps }, (_, i) => `t${i}`);
  return [
    ...(outs.length > 0 ? [`const ${out} = [];`] : []),
    `function ${f.name}(${f.params.join(", ")}) {`,
    ...(temps.length > 0 ? [`  let ${temps.join(", ")};`] : []),
    ...body,
    ...(outs.length > 0 ? functionReturn(g, null, "  ") : []),
    "}",
  ];
}

function columnSetup(i: number): string {
  return `const c${i} = ctx.columns[${i}], r${i} = c${i}.read, s${i} = c${i}.stride, q${i} = c${i}.row, n${i} = c${i}.count, st${i} = c${i}.strings, w${i} = c${i}.write, in${i} = c${i}.intern;`;
}

function load(binding: BindingInfo, i: number): string[] {
  const k = `k${i}`;
  const row = `(q${i} === 0 ? e_elemnum : q${i} === 1 ? e_ptnum : e_primnum)`;
  const lines =
    binding.kind === "input"
      ? [`  const x${i} = ${row};`, `  const ${k} = (x${i} >= 0 && x${i} < n${i} ? x${i} : n${i}) * s${i};`]
      : [`  const ${k} = ${row} * s${i};`];
  const t: Type = binding.valueType;
  if (t.type === "string") return [...lines, `  let b${i} = st${i}[r${i}[${k}]];`];
  if (t.type === "int" || t.type === "float") return [...lines, `  let b${i} = r${i}[${k}];`];
  const n = componentCount(t);
  const parts = Array.from({ length: n }, (_, c) => (c === 0 ? `r${i}[${k}]` : `r${i}[${k} + ${c}]`));
  return [...lines, `  let b${i} = [${parts.join(", ")}];`];
}

function store(binding: BindingInfo, i: number): string[] {
  if (!binding.written) return [];
  const t = binding.valueType;
  if (binding.kind === "group") return [`  w${i}[e_elemnum] = b${i} !== 0 ? 1 : 0;`];
  if (t.type === "string") return [`  w${i}[e_elemnum] = in${i}(b${i});`];
  if (t.type === "int" || t.type === "float") return [`  w${i}[e_elemnum] = b${i};`];
  const n = componentCount(t);
  const lines = [`  const o${i} = e_elemnum * ${n};`];
  for (let c = 0; c < n; c++) lines.push(`  w${i}[o${i} + ${c}] = b${i}[${c}];`);
  return lines;
}

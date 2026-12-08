// What an operation is: a pure function over geometries and parm values, declared
// next to the data of its node type (name, label, inputs, parms). Plain data only:
// the adapter turns a declaration into a lovely-nodes node type, the cook runs the
// function. Nothing here knows about the graph or the UI. See docs/ARCHITECTURE.md,
// "Operations".
import type { Geometry } from "../geometry/index.js";
import type { SourceRange } from "../snippet/index.js";

/** The kinds of parm an operation declares (the same five lovely-nodes edits). */
export type ParmKind = "int" | "float" | "string" | "toggle" | "menu";

/** A plain parm value, as an operation receives it. */
export type PlainParmValue = number | string | boolean;

/** The parm values an operation runs with, every declared parm present. */
export type Parms = Readonly<Record<string, PlainParmValue>>;

export type MenuItem = { readonly token: string; readonly label: string };

export type ParmDeclaration = {
  readonly name: string;
  readonly label: string;
  readonly kind: ParmKind;
  readonly default: PlainParmValue;
  /** For `menu`: the tokens stored and their labels, in menu order. */
  readonly menu?: readonly MenuItem[];
  /** Soft slider range of an int or float parm. */
  readonly range?: readonly [number, number];
  /** For `string`: the value is code or text over several lines (a hint for the editor, if it has one). */
  readonly multiline?: boolean;
  /** One or two sentences: what the parm does, its units, its special values. */
  readonly help: string;
};

export type InputDeclaration = {
  readonly label: string;
  readonly required: boolean;
};

export type MultiInputDeclaration = {
  readonly label: string;
  readonly min: number;
};

export type OperationDeclaration = {
  /** Short and unique, lower case (`attribwrangle`); new nodes are named after it. */
  readonly name: string;
  /** Title Case, for the Tab menu (`Attribute Wrangle`). */
  readonly label: string;
  /** What it does, a sentence or a short paragraph; the first sentence stands alone. */
  readonly description: string;
  readonly aliases?: readonly string[];
  /** Fixed inputs in order; the required ones come first. */
  readonly inputs: readonly InputDeclaration[];
  /**
   * An ordered list of wires after the fixed inputs, as Houdini's Merge has (lovely-nodes'
   * multi-input). Its wires are the inputs after the fixed ones, in wire order, no gaps;
   * `min` is the fewest wires the node runs with.
   */
  readonly multiInput?: MultiInputDeclaration;
  readonly parms: readonly ParmDeclaration[];
};

/** Something an operation reports: plain data, never thrown. `range` points into a snippet parm's text. */
export type OperationProblem = {
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly range?: SourceRange;
};

export type OperationResult = {
  readonly geometry: Geometry;
  readonly problems: readonly OperationProblem[];
  /** Lines the operation printed (a wrangle's `printf`). */
  readonly log: readonly string[];
};

/**
 * Input geometries by input index; `undefined` where an input is not connected. The
 * fixed inputs come first, then one entry per wire of the multi-input, in wire order
 * (`undefined` where a wire leads to nothing, e.g. through a bypassed node).
 * The cook only runs an operation whose required inputs are all present.
 */
export type OperationInputs = readonly (Geometry | undefined)[];

/** Pure: never mutates its inputs and never throws. */
export type OperationRun = (inputs: OperationInputs, parms: Parms) => OperationResult;

export type Operation = {
  readonly declaration: OperationDeclaration;
  readonly run: OperationRun;
  /**
   * Set only on an operation that can output stored geometry instead of computing
   * (File Cache). Given the node's parm values, the name of the stashed geometry to
   * output, or undefined to run normally. When it gives a name, the cook outputs the
   * stash's geometry under that name and does not cook the node's inputs, so nothing
   * above the node is computed. The operation itself never sees the stash.
   */
  readonly stashName?: (parms: Parms) => string | undefined;
};

/** A result with no problems and no log. */
export function cleanResult(geometry: Geometry): OperationResult {
  return { geometry, problems: [], log: [] };
}

/** A menu parm's value as one of its tokens: the default when the value is not a token. */
export function menuToken(parms: Parms, declaration: ParmDeclaration): string {
  const value = parms[declaration.name];
  const tokens = (declaration.menu ?? []).map((item) => item.token);
  if (typeof value === "string" && tokens.includes(value)) return value;
  return String(declaration.default);
}

/** A string parm's value; a number or boolean is turned into text. */
export function stringParm(parms: Parms, name: string, fallback: string): string {
  const value = parms[name];
  return value === undefined ? fallback : String(value);
}

/** A float or int parm's value as a finite number: the fallback when it is missing or not a finite number. */
export function numberParm(parms: Parms, name: string, fallback: number): number {
  const value = parms[name];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  return fallback;
}

/** A toggle parm's value; a number is on when non-zero. */
export function toggleParm(parms: Parms, name: string, fallback: boolean): boolean {
  const value = parms[name];
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return fallback;
}

/** Three float parms `<prefix>x`, `<prefix>y`, `<prefix>z`, as Houdini names a vector parm's components (ADR 0006). */
export function vectorParms(
  prefix: string,
  label: string,
  fallback: number,
  help: string,
  range: readonly [number, number] = [-10, 10],
): ParmDeclaration[] {
  return (["x", "y", "z"] as const).map((axis) => ({
    name: `${prefix}${axis}`,
    label: `${label} ${axis.toUpperCase()}`,
    kind: "float",
    default: fallback,
    range,
    help,
  }));
}

/** The values of three parms made by `vectorParms`. */
export function vectorParm(parms: Parms, prefix: string, fallback: number): [number, number, number] {
  return [numberParm(parms, `${prefix}x`, fallback), numberParm(parms, `${prefix}y`, fallback), numberParm(parms, `${prefix}z`, fallback)];
}

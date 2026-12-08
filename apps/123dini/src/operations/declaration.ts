// What an operation is: a pure function over geometries and parm values, declared
// next to the data of its node type (name, label, inputs, parms). Plain data only:
// the adapter turns a declaration into a lovely-nodes node type, the cook runs the
// function. Nothing here knows about the graph or the UI. See docs/ARCHITECTURE.md,
// "Operations".
import type { Geometry } from "../geometry/index.js";
import type { SourceRange } from "../snippet/index.js";

/** The kinds of parm an operation declares (the same five lovely-nodes edits). */
/** `node`: a path to another node, relative to the holder (`../foreach_end1`); operations read it as a string. */
export type ParmKind = "int" | "float" | "string" | "toggle" | "menu" | "node";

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
  /**
   * A component of a vector parm (`vectorParms`): the parms of one tuple share it and
   * sit next to each other, x first. The editor draws them as one row (`t` → `tx ty tz`).
   */
  readonly tuple?: { readonly name: string; readonly label: string };
  /**
   * For `string`: a ▾ menu of the group names of the node's first input, a pick added to
   * or taken out of the pattern. The app supplies the names (lovely-nodes' string menus).
   */
  readonly groupMenu?: boolean;
};

export type InputDeclaration = {
  /** A short name for the Parameter panel's input row (`Input 1`, `Geometry`). */
  readonly label: string;
  readonly required: boolean;
  /** One or two sentences for the input's tooltip and the node reference: what it takes and how the node uses it. */
  readonly help?: string;
};

/**
 * A button in the Parameter panel (Houdini's Save to Disk). It holds no value, so the
 * operation never sees it: pressing it tells the app, which does the work.
 */
export type ButtonDeclaration = {
  readonly name: string;
  /** The button's text. */
  readonly label: string;
  /** One or two sentences: what pressing it does. */
  readonly help: string;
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
  /** Multiparms, drawn after the parms: a variable number of instances of a block of parms. */
  readonly multiparms?: readonly MultiParmDeclaration[];
  /** Buttons, drawn after the parms. */
  readonly buttons?: readonly ButtonDeclaration[];
  /** What the viewport selects for this node when Enter is pressed over it (ADR 0016). */
  readonly selector?: SelectorDeclaration;
  /**
   * The node's role in a block (lovely-nodes ADR 0030; ADR 0021 here): a `begin` or `meta`
   * names its `end` with its `node` parm `link`. The cook runs blocks as loops.
   */
  readonly block?: BlockRoleDeclaration;
};

export type BlockRoleDeclaration = { readonly role: "begin" | "meta"; readonly link: string } | { readonly role: "end" };

/**
 * A multiparm, as Houdini's (lovely-nodes 0.3): its count is an int parm `name`; each
 * block parm's name holds one `#`, the instance number from 1 (`pt#x` → `pt1x`, `pt2x`).
 */
export type MultiParmDeclaration = {
  readonly name: string;
  /** The count's label, e.g. `Number of Points`. */
  readonly label: string;
  /** Instances a new node starts with. */
  readonly default: number;
  readonly help: string;
  readonly parms: readonly ParmDeclaration[];
};

/** A block parm's name for instance `index`: its `#` replaced by the number. */
export function instanceName(blockName: string, index: number): string {
  return blockName.replace("#", String(index));
}

/** How many instances a node holding `parms` has: a whole number from 0, else 0. */
export function multiparmCount(parms: Parms, multi: MultiParmDeclaration): number {
  const value = parms[multi.name];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** The count of a multiparm as a parm declaration (an int). */
export function countParm(multi: MultiParmDeclaration): ParmDeclaration {
  return { name: multi.name, label: multi.label, kind: "int", default: multi.default, help: multi.help };
}

/**
 * The declaration of the parm a node stores as `name`: a plain parm, a multiparm's
 * count, or a block parm of any instance (`pt3y` matches `pt#y`), renamed to `name`.
 */
export function findParm(declaration: OperationDeclaration, name: string): ParmDeclaration | undefined {
  const plain = declaration.parms.find((parm) => parm.name === name);
  if (plain !== undefined) return plain;
  for (const multi of declaration.multiparms ?? []) {
    if (multi.name === name) return countParm(multi);
    for (const parm of multi.parms) {
      const [before, after] = parm.name.split("#") as [string, string | undefined];
      if (after === undefined || !name.startsWith(before) || !name.endsWith(after)) continue;
      const number = name.slice(before.length, name.length - after.length);
      if (/^[1-9]\d*$/.test(number)) return { ...parm, name };
    }
  }
  return undefined;
}

/**
 * Every parm a node holding `parms` has, as the cook fills them: the plain parms, then
 * per multiparm its count and each instance's block parms, renamed.
 */
export function declaredParms(declaration: OperationDeclaration, parms: Parms): ParmDeclaration[] {
  const out: ParmDeclaration[] = [...declaration.parms];
  for (const multi of declaration.multiparms ?? []) {
    out.push(countParm(multi));
    const count = multiparmCount(parms, multi);
    for (let index = 1; index <= count; index++) for (const parm of multi.parms) out.push({ ...parm, name: instanceName(parm.name, index) });
  }
  return out;
}

/** A class of elements the viewport picks for a node's group pattern. */
export type SelectorClass = "point" | "primitive" | "edge";

/**
 * A node's selector, as Houdini's: the string parm the picked elements are written to
 * as a pattern, the classes it may name (the first is the default), and the menu parm
 * whose tokens `points`, `prims`, `edges` say which class it names.
 */
export type SelectorDeclaration = {
  readonly parm: string;
  readonly classes: readonly SelectorClass[];
  readonly typeParm?: string;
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
  /** Set only on an operation that stores and loads geometry in the stash (File Cache). */
  readonly stash?: StashUse;
  /**
   * Which of its `count` wired inputs the operation reads with these parms (ADR 0017);
   * the cook cooks only those and passes undefined for the rest. Unset: every input.
   */
  readonly inputsUsed?: (parms: Parms, count: number) => readonly number[];
};

/**
 * How a node uses the stash (ADR 0008). The operation itself never sees the stash:
 * the cook loads from it, and the app saves into it when the save button is pressed.
 */
export type StashUse = {
  /** The name the node stores and loads its geometry under. */
  readonly name: (parms: Parms) => string;
  /** Whether the node outputs the stashed geometry instead of running; its inputs are then not cooked. */
  readonly loads: (parms: Parms) => boolean;
  /** The button that stores the geometry arriving at input 1 under `name`, if the node has one (File Cache). */
  readonly saveButton?: string;
  /** What the node says when nothing is stored under its name; unset: that nothing is cached under it. */
  readonly missing?: (parms: Parms) => string;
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
  size: 2 | 3 | 4 = 3,
): ParmDeclaration[] {
  return (["x", "y", "z", "w"] as const).slice(0, size).map((axis) => ({
    name: `${prefix}${axis}`,
    label: `${label} ${axis.toUpperCase()}`,
    kind: "float",
    default: fallback,
    range,
    help,
    tuple: { name: prefix, label },
  }));
}

/** The values of three parms made by `vectorParms`. */
export function vectorParm(parms: Parms, prefix: string, fallback: number): [number, number, number] {
  return [numberParm(parms, `${prefix}x`, fallback), numberParm(parms, `${prefix}y`, fallback), numberParm(parms, `${prefix}z`, fallback)];
}

import type { ParmValue } from "./graph.js";
import { parseParmCondition } from "./parm-condition.js";
import { rampBlock } from "./ramp.js";

/** `namespace::name::vN`, e.g. `ffmpeg::transpose::v1`. */
export type NodeTypeRef = string;

/** A port type named by the adapter, e.g. `video`. Core only compares the strings. */
export type PortType = string;

export type InputPort = {
  /** Port types this input accepts; `*` accepts anything. */
  readonly accepts: readonly PortType[];
  /** A short name for the Parameter panel's input row, e.g. `Geometry`; `Input N` without one. */
  readonly label?: string;
  /** One or two sentences for the editor's tooltip and the node reference: what the input takes and how the node uses it. */
  readonly help?: string;
};

/**
 * A multi-input: an ordered list of wires that compacts when one is removed. Its wires
 * continue the input numbering after the fixed inputs (flat numbering).
 */
export type MultiInputPort = InputPort & {
  /** Fewest wires `validate` accepts; defaults to 0. */
  readonly min?: number;
};

export type OutputPort = {
  readonly type: PortType;
  readonly label?: string;
  /** One or two sentences for the node reference: what comes out of this output. */
  readonly help?: string;
};

/**
 * The kinds of parm: those that hold a value, `button`, which holds none, `multi`,
 * a multiparm (ADR 0029), whose count is stored as an int, `folder`, which only
 * groups other templates (ADR 0040), and `ramp`, a multiparm of keys (ADR 0042).
 */
export type ParmKind = ValueParmKind | "button" | "multi" | "folder" | "ramp";

/**
 * The kinds of parm that hold a value in the graph. A `node` parm holds a path to a
 * node (ADR 0030), relative to the holder (`../end1`) or absolute (`/net/end1`), as a
 * plain string; `""` names no node. A `color` (ADR 0036) is a tuple of 3 (RGB) or 4
 * (RGBA) floats, stored as `float` components named `name` plus `r`, `g`, `b`, `a`.
 */
export type ValueParmKind = "int" | "float" | "string" | "toggle" | "menu" | "node" | "color";

/** How a pick from a `string` parm's host-supplied menu changes its text (ADR 0027). */
export type StringMenuMode = "replace" | "toggle";

/** A parm template: one that holds a value, a button, a multiparm (ADR 0029), or a folder of templates (ADR 0040). */
export type ParmTemplate = ValueParmTemplate | ButtonParmTemplate | MultiParmTemplate | FolderParmTemplate | RampParmTemplate;

/** How a ramp key leads to the next one (ADR 0042), Houdini's tokens. */
export type RampInterp = "constant" | "linear" | "catmull-rom" | "monotonecubic";

/** One key of a ramp's default: a position from 0 to 1, a number (a float ramp) or red, green and blue (a colour ramp). */
export type RampKey = {
  readonly pos: number;
  readonly value: number | readonly [number, number, number];
  /** `linear` without one. */
  readonly interp?: RampInterp;
};

/**
 * A ramp (ADR 0042, Houdini's Float Ramp and Color Ramp): a curve or a gradient
 * edited as one parm. Stored as a multiparm the library generates (`rampBlock`):
 * the count under `name`, per key `name#pos`, `name#value` (float) or the colour
 * `name#c`, and the menu `name#interp`, all flat. Evaluating it is the host's
 * (`rampValueAt` draws it in the panel and may serve the host too).
 */
export type RampParmTemplate = {
  readonly name: string;
  readonly label?: string;
  readonly type: "ramp";
  readonly ramp: "float" | "color";
  /** The keys a new node starts with; two linear keys 0 → 1 (black → white) without it. */
  readonly default?: readonly RampKey[];
  readonly help?: string;
  readonly disableWhen?: string;
  readonly hideWhen?: string;
};

/** A template that is no folder: what a node stores or presses, through `declaredParms`. */
export type UnfoldedParmTemplate = Exclude<ParmTemplate, FolderParmTemplate>;

/**
 * How a folder is drawn (ADR 0040, Houdini's folder types): one of a row of tabs
 * (folders of style `tabs` that follow each other in one list), a heading that
 * collapses, or a framed group that is always open.
 */
export type FolderStyle = "tabs" | "collapsible" | "simple";

/**
 * A folder (ADR 0040): groups templates in the Parameter panel and nothing else.
 * It holds no value; the parms inside are stored flat by their own names, as if
 * the folder were not there, so regrouping never changes a saved graph. Folders
 * nest; a multiparm's block holds none.
 */
export type FolderParmTemplate = {
  /** Unique among the type's template names (`createRegistry` checks it); the panel remembers the folder by it. */
  readonly name: string;
  /** The tab's or heading's text. */
  readonly label: string;
  readonly type: "folder";
  readonly style: FolderStyle;
  /** A `collapsible` folder that starts closed; other styles ignore it. */
  readonly collapsed?: boolean;
  readonly parms: readonly ParmTemplate[];
  /** The tab's or heading's tooltip. */
  readonly help?: string;
  /**
   * Houdini's Disable When (ADR 0041): while it holds, the Parameter panel shows
   * this greyed and takes no input, e.g. `"{ mode != noise } { type == 0 }"`.
   * Only the panel reacts; values and commands ignore it.
   */
  readonly disableWhen?: string;
  /** Houdini's Hide When (ADR 0041): while it holds, the Parameter panel leaves this out. */
  readonly hideWhen?: string;
};

/**
 * The templates of `parms` with every folder opened, depth first in order, the
 * folders themselves left out (ADR 0040): what a node stores is declared by these.
 */
export function unfoldedTemplates(parms: readonly ParmTemplate[]): UnfoldedParmTemplate[] {
  const templates: UnfoldedParmTemplate[] = [];
  for (const template of parms) {
    if (template.type === "folder") templates.push(...unfoldedTemplates(template.parms));
    else templates.push(template);
  }
  return templates;
}

/** A template a multiparm's block may hold: a value parm (a tuple too) or a button; no nested multiparm. */
export type BlockParmTemplate = ValueParmTemplate | ButtonParmTemplate;

/** How many components a tuple parm has (ADR 0029). */
export type TupleSize = 2 | 3 | 4;

/**
 * A multiparm (ADR 0029, Houdini's): a variable number of instances of a block of
 * parms. The count is stored as an int parm named `name`; each child's name holds
 * one `#`, replaced by the instance number from 1 (`pt#` gives `pt1`, `pt2`, …),
 * and each instance's parms are stored flat beside the others (`pt1x`, `usept1`).
 */
export type MultiParmTemplate = {
  readonly name: string;
  /** The count's label, e.g. `Number of Points`. */
  readonly label?: string;
  readonly type: "multi";
  /** Instances a new node starts with; 0 without it. */
  readonly default?: number;
  /** The block repeated per instance. */
  readonly parms: readonly BlockParmTemplate[];
  readonly help?: string;
  /**
   * Houdini's Disable When (ADR 0041): while it holds, the Parameter panel shows
   * this greyed and takes no input, e.g. `"{ mode != noise } { type == 0 }"`.
   * Only the panel reacts; values and commands ignore it.
   */
  readonly disableWhen?: string;
  /** Houdini's Hide When (ADR 0041): while it holds, the Parameter panel leaves this out. */
  readonly hideWhen?: string;
};

export type ValueParmTemplate = {
  readonly name: string;
  readonly label?: string;
  readonly type: ValueParmKind;
  readonly default: ParmValue;
  /** Menu tokens; a menu value is stored as one of these. */
  readonly menuItems?: readonly string[];
  readonly menuLabels?: readonly string[];
  /**
   * Slider range `[min, max]` of an int or float parm in the editor. A soft
   * range, as in Houdini: a typed value outside it is still valid. Without it
   * the editor picks a range around the default.
   */
  readonly range?: readonly [number, number];
  /**
   * Locks the low end of `range` (Houdini's strict min, ADR 0035): `node/create`
   * and `parm/set` refuse a plain value below it (`parm-out-of-range`), `validate`
   * reports one loaded from a file, and the editor clamps what is typed or dragged.
   * An expression is not checked. A tuple applies it to each component. Needs `range`.
   */
  readonly lockMin?: boolean;
  /** Locks the high end of `range`, as `lockMin` does the low end. */
  readonly lockMax?: boolean;
  /**
   * A `string` parm holding several lines (a code snippet): the editor draws
   * it as a multi-line text field. Only a hint for the editor: the value is
   * still one plain string, and other parm kinds ignore it.
   */
  readonly multiline?: boolean;
  /**
   * A `string` parm with a menu of choices the host supplies when it opens
   * (a geometry's group names, ADR 0027): the editor draws a menu button beside
   * the field. A pick replaces the text (`"replace"`), or adds the item to the
   * space-separated text, or removes it when present (`"toggle"`). Only a hint
   * for the editor: the text stays free to edit, and other parm kinds ignore it.
   */
  readonly menu?: StringMenuMode;
  /**
   * A `string` parm holding a file path (ADR 0037, Houdini's File parm): the
   * editor draws a browse button beside the field, which asks the host to choose
   * a file (`chooseFile`). Only a hint for the editor: the value is still one
   * plain string, and other parm kinds ignore it.
   */
  readonly file?: boolean;
  /** One or two sentences for the editor's tooltip and the node reference: what the parm does, its units, its special values. */
  readonly help?: string;
  /**
   * An `int` or `float` tuple (ADR 0029): 2 to 4 components stored flat as parms
   * named `name` plus `x`, `y`, `z`, `w` (`t` gives `tx`, `ty`, `tz`), drawn in one
   * row. A `color` is always a tuple (ADR 0036): 3 components without `size`, 4
   * with `size: 4`, named `name` plus `r`, `g`, `b`, `a` (`cd` gives `cdr`, `cdg`,
   * `cdb`); 2 is refused. Other kinds ignore it. Each component defaults to
   * `default`, or to its entry of `defaults` when given.
   */
  readonly size?: TupleSize;
  /**
   * The node types a `node` parm's picker offers (ADR 0038), e.g. a Block Begin's
   * link `["ffmpeg::block_end"]`: an entry without its version fits every version,
   * one with it only that version. Only data for the editor: a typed path naming
   * another type is still valid, and other kinds ignore it.
   */
  readonly nodeTypes?: readonly string[];
  /** Per-component defaults of a tuple, e.g. `[1, 1, 1]`; `default` for a missing entry. */
  readonly defaults?: readonly number[];
  /**
   * Houdini's Disable When (ADR 0041): while it holds, the Parameter panel shows
   * this greyed and takes no input, e.g. `"{ mode != noise } { type == 0 }"`.
   * Only the panel reacts; values and commands ignore it.
   */
  readonly disableWhen?: string;
  /** Houdini's Hide When (ADR 0041): while it holds, the Parameter panel leaves this out. */
  readonly hideWhen?: string;
};

/**
 * A button (Houdini's Save to Disk, Reload): the Parameter panel draws it, and
 * pressing it tells the host, which does the work (ADR 0026). It holds no value:
 * nodes never store it, `parm/set` refuses it, and a press changes no graph.
 */
export type ButtonParmTemplate = {
  readonly name: string;
  /** The button's text; the name without one. */
  readonly label?: string;
  readonly type: "button";
  /** One or two sentences for the editor's tooltip and the node reference: what pressing it does. */
  readonly help?: string;
  /**
   * Houdini's Disable When (ADR 0041): while it holds, the Parameter panel shows
   * this greyed and takes no input, e.g. `"{ mode != noise } { type == 0 }"`.
   * Only the panel reacts; values and commands ignore it.
   */
  readonly disableWhen?: string;
  /** Houdini's Hide When (ADR 0041): while it holds, the Parameter panel leaves this out. */
  readonly hideWhen?: string;
};

/** Whether the template holds one value (every kind but `button`, `multi`, `folder` and `ramp`). */
export function holdsValue(template: ParmTemplate): template is ValueParmTemplate {
  return template.type !== "button" && template.type !== "multi" && template.type !== "folder" && template.type !== "ramp";
}

/**
 * A node type's role in a block (ADR 0030): a `begin` or `meta` names its block's
 * `end` through `link`, one of its own `node` parms.
 */
export type BlockRole =
  | { readonly role: "begin" | "meta"; readonly link: string }
  | { readonly role: "end" };

/**
 * The outlines a node can be drawn with (ADR 0034), all inside its box, so
 * ports and hit-testing stay the same: `rectangle` is the default.
 */
export type NodeShape = "rectangle" | "pill" | "hexagon" | "funnel-down" | "arrow-down";

/** The schema an adapter registers for a kind of node. */
export type NodeType = {
  readonly type: NodeTypeRef;
  /**
   * The name people read, e.g. `Flip Horizontal` for `ffmpeg::hflip::v1`. The
   * Tab menu shows and searches it, and also finds it by the initials of its
   * words (`fh`). New nodes are still named after the type (`hflip1`).
   */
  readonly label?: string;
  /** What the node does, in a sentence or a short paragraph, for the editor and the node reference. */
  readonly description?: string;
  /** More names the Tab menu finds the type by, e.g. `mirror` for a horizontal flip. */
  readonly aliases?: readonly string[];
  /**
   * The colour the editor fills this type's nodes with (ADR 0033), a CSS colour,
   * e.g. `#2f6b55`, Houdini's default node colour of an asset. A node coloured by
   * the user shows its own instead. Display data like `label`: never saved in graphs.
   */
  readonly colour?: string;
  /**
   * The outline the editor draws this type's nodes with (ADR 0034), e.g.
   * `funnel-down` for a network's output; a node given a shape by the user shows
   * its own instead. Display data like `colour`: never saved in graphs.
   */
  readonly shape?: NodeShape;
  /**
   * The id of the picture drawn inside the node's box and beside its label in the
   * Tab menu (ADR 0032), e.g. `flip-horizontal`. The host turns the id into a
   * picture (the editor's `nodeIcon` option); the library ships none. Display data
   * like `label`: never saved in graphs.
   */
  readonly icon?: string;
  /**
   * Where the Tab menu files the type while nothing is typed: a submenu path,
   * levels split by `/`, e.g. `Video/Transform` (ADR 0039). Left out, the type
   * sits at the menu's top level. Typing searches every type regardless.
   */
  readonly category?: string;
  /** Fixed inputs, numbered from 0; each keeps its index. */
  readonly inputs: readonly InputPort[];
  /** At most one, always after the fixed inputs: its wires are inputs `inputs.length`, `inputs.length + 1`, … */
  readonly multiInput?: MultiInputPort;
  readonly outputs: readonly OutputPort[];
  /** How many leading fixed inputs are required; defaults to all of them. The multi-input has its own `min`. */
  readonly minInputs?: number;
  readonly parms: readonly ParmTemplate[];
  /**
   * The node's role in a block (ADR 0030), Houdini's Block Begin / Block End. Core
   * checks the structure (`validate`) and gives the members (`blocksOf`); what a block
   * means is the adapter's.
   */
  readonly block?: BlockRole;
};

/** Immutable lookup of node types by reference. */
export type NodeTypeRegistry = Readonly<Record<NodeTypeRef, NodeType>>;

/**
 * The registry of `nodeTypes`. Throws on a mistake in the types themselves: a type
 * registered twice, a parm locking an end of a range it does not have (ADR 0035),
 * a colour of size 2 (ADR 0036), a folder named like another template (ADR 0040),
 * or a Disable When / Hide When that does not parse or uses `#` outside a
 * multiparm's block (ADR 0041).
 */
export function createRegistry(nodeTypes: readonly NodeType[]): NodeTypeRegistry {
  const registry: Record<NodeTypeRef, NodeType> = {};
  for (const nodeType of nodeTypes) {
    if (Object.hasOwn(registry, nodeType.type)) {
      throw new Error(`node type ${nodeType.type} is registered twice`);
    }
    checkLocks(nodeType);
    checkColours(nodeType);
    checkFolderNames(nodeType);
    checkConditions(nodeType);
    registry[nodeType.type] = nodeType;
  }
  return registry;
}

function checkColours(nodeType: NodeType): void {
  for (const template of parmTemplatesOf(nodeType)) {
    if (template.type === "color" && template.size !== undefined && template.size !== 3 && template.size !== 4) {
      throw new Error(`colour parm ${template.name} of ${nodeType.type} has size ${String(template.size)}; a colour has 3 or 4 components`);
    }
  }
}

/** Every template of the type that is no folder, folders opened and a multiparm's block included. */
function parmTemplatesOf(nodeType: NodeType): UnfoldedParmTemplate[] {
  const templates: UnfoldedParmTemplate[] = [];
  for (const template of unfoldedTemplates(nodeType.parms)) {
    templates.push(template);
    if (template.type === "multi") templates.push(...template.parms);
    if (template.type === "ramp") templates.push(...rampBlock(template).parms);
  }
  return templates;
}

/** Throws on a condition that does not parse, or names a parm with `#` outside a multiparm's block (ADR 0041). */
function checkConditions(nodeType: NodeType): void {
  const check = (template: ParmTemplate, inBlock: boolean): void => {
    for (const key of ["disableWhen", "hideWhen"] as const) {
      const text = template[key];
      if (text === undefined) continue;
      const parsed = parseParmCondition(text);
      if (!parsed.ok) throw new Error(`${key} of ${template.name} in ${nodeType.type}: ${parsed.message} at ${String(parsed.at)}`);
      const numbered = parsed.groups.some((group) => group.some((term) => term.parm.includes("#")));
      if (numbered && !inBlock) throw new Error(`${key} of ${template.name} in ${nodeType.type} uses # outside a multiparm's block`);
    }
  };
  const walk = (parms: readonly ParmTemplate[]): void => {
    for (const template of parms) {
      check(template, false);
      if (template.type === "folder") walk(template.parms);
      if (template.type === "multi") for (const child of template.parms) check(child, true);
    }
  };
  walk(nodeType.parms);
}

/** Throws when a folder's name is another folder's or a template's (ADR 0040). */
function checkFolderNames(nodeType: NodeType): void {
  const names = new Set(unfoldedTemplates(nodeType.parms).map((template) => template.name));
  const folders = new Set<string>();
  const walk = (parms: readonly ParmTemplate[]): void => {
    for (const template of parms) {
      if (template.type !== "folder") continue;
      if (names.has(template.name) || folders.has(template.name)) {
        throw new Error(`folder ${template.name} of ${nodeType.type} is named like another template`);
      }
      folders.add(template.name);
      walk(template.parms);
    }
  };
  walk(nodeType.parms);
}

function checkLocks(nodeType: NodeType): void {
  for (const template of parmTemplatesOf(nodeType)) {
    if (!holdsValue(template) || template.range !== undefined) continue;
    for (const lock of ["lockMin", "lockMax"] as const) {
      if (template[lock] === true) throw new Error(`parm ${template.name} of ${nodeType.type} sets ${lock} without a range`);
    }
  }
}

export function getNodeType(types: NodeTypeRegistry, ref: NodeTypeRef): NodeType | undefined {
  return Object.hasOwn(types, ref) ? types[ref] : undefined;
}

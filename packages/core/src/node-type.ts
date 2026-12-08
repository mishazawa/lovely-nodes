import type { ParmValue } from "./graph.js";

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

/** The kinds of parm: the six that hold a value, and `button`, which holds none. */
export type ParmKind = ValueParmKind | "button";

/**
 * The kinds of parm that hold a value in the graph. A `node` parm holds a path to a
 * node (ADR 0029), relative to the holder (`../end1`) or absolute (`/net/end1`), as a
 * plain string; `""` names no node.
 */
export type ValueParmKind = "int" | "float" | "string" | "toggle" | "menu" | "node";

/** How a pick from a `string` parm's host-supplied menu changes its text (ADR 0027). */
export type StringMenuMode = "replace" | "toggle";

/** A parm template: one that holds a value, or a button. */
export type ParmTemplate = ValueParmTemplate | ButtonParmTemplate;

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
  /** One or two sentences for the editor's tooltip and the node reference: what the parm does, its units, its special values. */
  readonly help?: string;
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
};

/** Whether the template holds a value (every kind but `button`). */
export function holdsValue(template: ParmTemplate): template is ValueParmTemplate {
  return template.type !== "button";
}

/**
 * A node type's role in a block (ADR 0029): a `begin` or `meta` names its block's
 * `end` through `link`, one of its own `node` parms.
 */
export type BlockRole =
  | { readonly role: "begin" | "meta"; readonly link: string }
  | { readonly role: "end" };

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
  /** Fixed inputs, numbered from 0; each keeps its index. */
  readonly inputs: readonly InputPort[];
  /** At most one, always after the fixed inputs: its wires are inputs `inputs.length`, `inputs.length + 1`, … */
  readonly multiInput?: MultiInputPort;
  readonly outputs: readonly OutputPort[];
  /** How many leading fixed inputs are required; defaults to all of them. The multi-input has its own `min`. */
  readonly minInputs?: number;
  readonly parms: readonly ParmTemplate[];
  /**
   * The node's role in a block (ADR 0029), Houdini's Block Begin / Block End. Core
   * checks the structure (`validate`) and gives the members (`blocksOf`); what a block
   * means is the adapter's.
   */
  readonly block?: BlockRole;
};

/** Immutable lookup of node types by reference. */
export type NodeTypeRegistry = Readonly<Record<NodeTypeRef, NodeType>>;

export function createRegistry(nodeTypes: readonly NodeType[]): NodeTypeRegistry {
  const registry: Record<NodeTypeRef, NodeType> = {};
  for (const nodeType of nodeTypes) {
    if (Object.hasOwn(registry, nodeType.type)) {
      throw new Error(`node type ${nodeType.type} is registered twice`);
    }
    registry[nodeType.type] = nodeType;
  }
  return registry;
}

export function getNodeType(types: NodeTypeRegistry, ref: NodeTypeRef): NodeType | undefined {
  return Object.hasOwn(types, ref) ? types[ref] : undefined;
}

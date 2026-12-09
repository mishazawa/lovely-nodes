import {
  baseNameOfType,
  templateParms,
  rampKeysOf,
  type HeldRampKey,
  type RampParmTemplate,
  conditionHolds,
  declaredParm,
  isValueOfKind,
  parseParmCondition,
  type NodeType,
  type DeclaredParm,
  type FolderParmTemplate,
  type FolderStyle,
  type ParmTemplate,
  getNodeType,
  holdsValue,
  isExpression,
  isFixedParm,
  isSubnet,
  nameOf,
  portsOf,
  type Graph,
  type MultiInputPort,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type ParmKind,
  type ButtonParmTemplate,
  type ValueParmTemplate,
  type ParmValue,
  type Path,
  type StringMenuMode,
} from "@lovely-nodes/core";
import { worstSeverity, type EditorProblem, type ProblemSeverity } from "./adapter-problem.js";

/** One entry of a menu parm's dropdown. */
export type PanelMenuOption = {
  readonly token: string;
  readonly label: string;
  /** False only for a stored token that is not in the menu (a problem), shown so the field tells the truth. */
  readonly valid: boolean;
};

export type PanelParm = {
  readonly name: string;
  readonly label: string;
  readonly kind: ParmKind;
  /** The value the node holds (the default when it holds none); null for a button, which holds nothing. */
  readonly value: ParmValue | null;
  /**
   * The text of the expression the parm holds (ADR 0023), shown in a text field
   * marked as an expression; null for a plain value. Text typed there that is a
   * value of the parm's kind replaces the expression with that value; other text
   * is the new expression (#251).
   */
  readonly expression: string | null;
  /**
   * A `string` parm whose template says `multiline`: drawn as a multi-line text
   * field (a code snippet). False for every other kind.
   */
  readonly multiline: boolean;
  /** Empty unless `kind` is `menu`. */
  readonly menu: readonly PanelMenuOption[];
  /**
   * A `string` parm whose template has a `menu` (ADR 0027): a menu button
   * beside the field lists the host's choices, and a pick replaces or toggles
   * a token in the text. Null for every other parm.
   */
  readonly hostMenu: StringMenuMode | null;
  /**
   * A `string` parm whose template says `file` (ADR 0037): a browse button beside
   * the field asks the host to choose a file. False for every other parm.
   */
  readonly file: boolean;
  /**
   * The node types a `node` parm's picker offers (ADR 0038, the template's
   * `nodeTypes`); null for every type, and for other kinds.
   */
  readonly nodeTypes: readonly string[] | null;
  /** The slider beside an int or float field; null for other kinds and read-only parms. */
  readonly slider: PanelSlider | null;
  /**
   * The worst of the node's problems that name this parm (a broken reference, an
   * adapter's problem with `parm`), so the panel can point at it; null for none.
   */
  readonly severity: ProblemSeverity | null;
  /** Those problems themselves, for the field's tooltip; empty for none. */
  readonly problems: readonly EditorProblem[];
  /** The template's `help`, shown on hover; null when it has none. */
  readonly help: string | null;
  /**
   * Shown but not editable: a parm fixed at creation (a subnet's `inputs` /
   * `outputs`), which `parm/set` refuses, or one its Disable When holds for.
   */
  readonly readOnly: boolean;
  /**
   * Its own Disable When, or one of a folder or multiparm holding it, holds
   * (ADR 0041): greyed and not editable (`readOnly` too); its context menu
   * offers only Copy Parameter.
   */
  readonly disabled: boolean;
};

/**
 * One row of the panel's parm table, in template order (ADR 0029): a parm, a
 * tuple's components side by side, a multiparm's count (with +, − and Clear),
 * the head of a multiparm instance (its number, with insert and remove), a row
 * of tabs or a collapsible or simple folder (ADR 0040), which hold rows of their own.
 */
export type PanelRow =
  | { readonly kind: "parm"; readonly parm: PanelParm }
  | {
      readonly kind: "tuple";
      /** The tuple's stored name without a component suffix (`t`, `pt2`). */
      readonly name: string;
      readonly label: string;
      readonly help: string | null;
      /** The worst problem of any component. */
      readonly severity: ProblemSeverity | null;
      /** Its components in order (`tx`, `ty`, `tz`; `cdr`, `cdg`, `cdb`). */
      readonly parms: readonly PanelParm[];
      /** A colour (ADR 0036): the panel draws a swatch after the components. */
      readonly color: boolean;
    }
  | { readonly kind: "count"; readonly parm: PanelParm }
  | {
      readonly kind: "instance";
      /** The multiparm's name (its count's). */
      readonly multi: string;
      /** From 1. */
      readonly index: number;
      /** The multiparm is disabled (ADR 0041): no insert or remove. */
      readonly disabled: boolean;
    }
  | {
      readonly kind: "tabs";
      /** The row's first folder's name: what the panel remembers the open tab under. */
      readonly key: string;
      /** In template order; exactly one is open. */
      readonly tabs: readonly PanelFolder[];
    }
  | { readonly kind: "folder"; readonly folder: PanelFolder }
  | {
      /**
       * A ramp (ADR 0042): its curve or gradient with the keys as handles, then
       * the selected key's fields (`rows`: position, value or colour,
       * interpolation). Every key's parms are in the model's flat `parms`.
       */
      readonly kind: "ramp";
      readonly name: string;
      readonly label: string;
      readonly help: string | null;
      readonly ramp: "float" | "color";
      /** Its count, a multiparm's (`multiparm/insert`, `multiparm/remove` take the ramp's name). */
      readonly count: PanelParm;
      /** The keys that can be drawn, in instance order (one holding an expression is left out). */
      readonly keys: readonly HeldRampKey[];
      /** The selected key's number from 1; 0 when there is none. */
      readonly selected: number;
      readonly rows: readonly PanelRow[];
      readonly disabled: boolean;
      /** The worst problem of any key's parm. */
      readonly severity: ProblemSeverity | null;
    };

/** A folder (ADR 0040): a tab of a row of tabs, a collapsible heading or a simple frame. */
export type PanelFolder = {
  readonly name: string;
  readonly label: string;
  readonly style: FolderStyle;
  readonly help: string | null;
  /** The open tab, an open collapsible folder; a simple folder is always open. Only an open folder's rows are drawn. */
  readonly open: boolean;
  /** The worst problem of any parm inside, nested folders included, so a closed folder still shows it. */
  readonly severity: ProblemSeverity | null;
  readonly rows: readonly PanelRow[];
};

/**
 * What the Parameter panel remembers of one node type's folders (ADR 0040), none
 * of it saved or undone: per row of tabs (by its first folder's name) the name of
 * the open tab, and per collapsible folder whether it is open. Missing entries take
 * the defaults: the first tab, and open unless the template says `collapsed`.
 */
export type FolderMemory = {
  readonly tabs: Readonly<Record<string, string>>;
  readonly open: Readonly<Record<string, boolean>>;
};

const NO_MEMORY: FolderMemory = { tabs: {}, open: {} };

/** How the model reads what is not in the graph. */
export type ParmPanelModelOptions = {
  /** What the panel remembers of the type's open tabs and folders (ADR 0040). */
  readonly folders?: FolderMemory | undefined;
  /**
   * The host's value of a parm holding an expression (ADR 0028's `evaluateParm`):
   * a Disable When or Hide When compares it when it is a value of the parm's kind;
   * without one the term is false (ADR 0041).
   */
  readonly evaluateParm?: ((path: Path, parm: string) => ParmValue | undefined) | undefined;
  /** The selected key of each ramp, by the ramp's name (ADR 0042): the panel's memory; key 1 without an entry. */
  readonly rampKeys?: Readonly<Record<string, number>> | undefined;
};

/** Bounds and step of a parm's slider. */
export type PanelSlider = {
  readonly min: number;
  readonly max: number;
  readonly step: number;
};

/** Steps across a float slider's range. */
export const FLOAT_SLIDER_STEPS = 100;

export type PanelInput = {
  readonly index: number;
  readonly label: string;
  /** The port's `help`, the label's tooltip; null when it has none. */
  readonly help: string | null;
  readonly required: boolean;
  /** The output wired into this input, or null when it is empty. */
  readonly source: OutputRef | null;
  /** A row of the multi-input: one per wire in order, or a single empty row when it has none. */
  readonly multi: boolean;
  /** Multi-input wires only: whether the wire can move one place up (earlier) or down (later). */
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
};

/** Everything the Parameter panel shows for one node, as plain data. */
export type ParmPanelModel = {
  readonly path: Path;
  readonly name: string;
  readonly nodeType: NodeTypeRef;
  /** The type's `label`, e.g. `Flip Horizontal`, or its short name (`hflip`) when it has none. */
  readonly typeLabel: string;
  /** The type's `description`; null when it has none or the type is not registered. */
  readonly description: string | null;
  /** False when the node's type is not registered: no parms or inputs can be shown. */
  readonly known: boolean;
  readonly display: boolean;
  readonly bypass: boolean;
  readonly template: boolean;
  readonly lock: boolean;
  /** A subnet: the panel offers "Extract contents". */
  readonly extractable: boolean;
  readonly inputs: readonly PanelInput[];
  readonly parms: readonly PanelParm[];
  /** How `parms` are laid out in the table: tuples grouped, multiparm counts and instance heads added (ADR 0029). */
  readonly rows: readonly PanelRow[];
  /** `validate`'s problems of the node, then the host's (ADR 0024). */
  readonly problems: readonly EditorProblem[];
};

/**
 * The panel for the node at `path`, generated from its type's parm templates,
 * or null when there is no such node. Its inputs list what feeds each one; a
 * subnet's are numbered from 1. `problems` is what the editor store shows
 * (`editorStore.getProblems()`: `validate`'s output and the host's problems);
 * only the node's own problems are kept. Parms and folders whose Hide When
 * holds are left out, and those whose Disable When holds are disabled (ADR 0041).
 */
export function parmPanelModel(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path | null,
  problems: readonly EditorProblem[],
  options: ParmPanelModelOptions = {},
): ParmPanelModel | null {
  if (path === null) return null;
  const node = graph.nodes[path];
  if (node === undefined) return null;
  const nodeType = getNodeType(types, node.type);
  const ports = portsOf(node, types);
  const ownProblems = problems.filter((problem) => problem.path === path);

  const inputs: PanelInput[] = [];
  const parms: PanelParm[] = [];
  if (ports !== undefined) {
    const required = ports.minInputs ?? ports.inputs.length;
    // A subnet's inputs are numbered from 1, as its dots and its `subnet_input` nodes are.
    const firstNumber = isSubnet(node) ? 1 : 0;
    ports.inputs.forEach((port, index) => {
      inputs.push({
        index,
        label: port.label ?? `Input ${index + firstNumber}`,
        help: port.help ?? null,
        required: index < required,
        source: sourceOf(graph, path, index),
        multi: false,
        canMoveUp: false,
        canMoveDown: false,
      });
    });
    if (ports.multiInput !== undefined) inputs.push(...multiInputRows(graph, path, ports.inputs.length, ports.multiInput));
  }
  let rows: PanelRow[] = [];
  if (nodeType !== undefined) {
    const context: RowsContext = {
      path,
      nodeType,
      held: node.parms,
      problems: ownProblems,
      folders: options.folders ?? NO_MEMORY,
      evaluateParm: options.evaluateParm,
      rampKeys: options.rampKeys ?? {},
      parms,
    };
    rows = rowsOf(nodeType.parms, context, false);
  }

  return {
    path,
    name: nameOf(path),
    nodeType: node.type,
    typeLabel: nodeType?.label ?? baseNameOfType(node.type),
    description: nodeType?.description ?? null,
    known: nodeType !== undefined,
    display: node.flags.display === true,
    bypass: node.flags.bypass === true,
    template: node.flags.template === true,
    lock: node.flags.lock === true,
    extractable: isSubnet(node),
    inputs,
    parms,
    rows,
    problems: ownProblems,
  };
}

/** What laying out the rows needs, and the flat list of parms they add to. */
type RowsContext = {
  readonly path: Path;
  readonly nodeType: NodeType;
  readonly held: Readonly<Record<string, ParmValue>>;
  readonly problems: readonly EditorProblem[];
  readonly folders: FolderMemory;
  readonly evaluateParm: ParmPanelModelOptions["evaluateParm"];
  readonly rampKeys: Readonly<Record<string, number>>;
  readonly parms: PanelParm[];
};

/**
 * Whether the template's `disableWhen` or `hideWhen` holds on the node (ADR 0041),
 * `#` in its names read as `instance` inside a multiparm's block. One that does
 * not parse never holds (`createRegistry` refuses it anyway).
 */
function conditionMet(
  template: { readonly disableWhen?: string; readonly hideWhen?: string },
  key: "disableWhen" | "hideWhen",
  context: RowsContext,
  instance: number | null,
): boolean {
  const text = template[key];
  if (text === undefined) return false;
  const parsed = parseParmCondition(text);
  if (!parsed.ok) return false;
  return conditionHolds(parsed.groups, (name) => conditionValue(context, instance === null ? name : name.split("#").join(String(instance))));
}

/** What a condition compares for the parm `name`: its plain value, or the host's value of its expression when that fits its kind. */
function conditionValue(context: RowsContext, name: string): ParmValue | undefined {
  const value = context.held[name];
  if (value === undefined || !isExpression(value)) return value;
  const evaluated = context.evaluateParm?.(context.path, name);
  const template = declaredParm(context.nodeType, context.held, name)?.template;
  if (evaluated === undefined || template === undefined || !holdsValue(template)) return undefined;
  return isValueOfKind(evaluated, template.type) ? evaluated : undefined;
}

/**
 * The rows of `templates`, in order: each template's parms as rows, folders as
 * `folder` rows and runs of `tabs` folders as one `tabs` row (ADR 0040), their
 * own rows laid out the same way. Adds every parm to `context.parms`.
 */
function rowsOf(templates: readonly ParmTemplate[], context: RowsContext, disabledAbove: boolean): PanelRow[] {
  const rows: PanelRow[] = [];
  // A hidden tab leaves its row, so the row's key is the first folder of the run, shown or not.
  let tabsKey: string | null = null;
  for (const template of templates) {
    if (template.type !== "folder" || template.style !== "tabs") tabsKey = null;
    if (conditionMet(template, "hideWhen", context, null)) continue;
    const disabled = disabledAbove || conditionMet(template, "disableWhen", context, null);
    if (template.type === "ramp") {
      rows.push(rampRow(template, context, disabled));
      continue;
    }
    if (template.type !== "folder") {
      rows.push(...templateRows(template, context, disabled));
      continue;
    }
    const last = rows[rows.length - 1];
    if (template.style === "tabs" && last?.kind === "tabs" && tabsKey === last.key) {
      rows[rows.length - 1] = { ...last, tabs: [...last.tabs, folderOf(template, false, context, disabled)] };
    } else if (template.style === "tabs") {
      tabsKey = template.name;
      rows.push({ kind: "tabs", key: template.name, tabs: [folderOf(template, false, context, disabled)] });
    } else {
      const open = template.style === "simple" || (context.folders.open[template.name] ?? template.collapsed !== true);
      rows.push({ kind: "folder", folder: folderOf(template, open, context, disabled) });
    }
  }
  // Each row of tabs opens the remembered tab, else its first.
  return rows.map((row) => (row.kind === "tabs" ? withOpenTab(row, context.folders.tabs[row.key]) : row));
}

function withOpenTab(row: Extract<PanelRow, { kind: "tabs" }>, remembered: string | undefined): PanelRow {
  const open = row.tabs.some((tab) => tab.name === remembered) ? remembered : row.tabs[0]?.name;
  return { ...row, tabs: row.tabs.map((tab) => ({ ...tab, open: tab.name === open })) };
}

function folderOf(template: FolderParmTemplate, open: boolean, context: RowsContext, disabled: boolean): PanelFolder {
  const first = context.parms.length;
  const rows = rowsOf(template.parms, context, disabled);
  return {
    name: template.name,
    label: template.label,
    style: template.style,
    help: template.help ?? null,
    open,
    severity: worstOf(context.parms.slice(first)),
    rows,
  };
}

/** A ramp's row (ADR 0042): every key's parms go to the flat list, the selected key's to its rows. */
function rampRow(template: RampParmTemplate, context: RowsContext, disabled: boolean): PanelRow {
  const first = context.parms.length;
  const all = templateRows(template, context, disabled);
  const count = context.parms[first];
  if (count === undefined) throw new Error(`ramp ${template.name} declares no count`);
  const keys = typeof count.value === "number" ? count.value : 0;
  const selected = keys === 0 ? 0 : Math.min(Math.max(context.rampKeys[template.name] ?? 1, 1), keys);
  // The selected key's rows: those after its instance head, up to the next head.
  const rows: PanelRow[] = [];
  let inKey = false;
  for (const row of all) {
    if (row.kind === "instance") inKey = row.index === selected;
    else if (inKey) rows.push(row);
  }
  return {
    kind: "ramp",
    name: template.name,
    label: template.label ?? template.name,
    help: template.help ?? null,
    ramp: template.ramp,
    count,
    keys: rampKeysOf(template, context.held),
    selected,
    rows,
    disabled,
    severity: worstOf(context.parms.slice(first)),
  };
}

/** The rows of one template that is no folder: its parms, tuples grouped, a multiparm's count and instance heads added. */
function templateRows(template: ParmTemplate, context: RowsContext, disabledAbove: boolean): PanelRow[] {
  const rows: PanelRow[] = [];
  let lastInstance = 0;
  for (const declared of templateParms(template, context.held)) {
    const instance = declared.instance;
    if (instance !== null && instance.index !== lastInstance) {
      lastInstance = instance.index;
      rows.push({ kind: "instance", multi: instance.multi.name, index: instance.index, disabled: disabledAbove });
    }
    // A block's parm has conditions of its own, `#` its instance (ADR 0041).
    const index = instance?.index ?? null;
    if (index !== null && conditionMet(declared.template, "hideWhen", context, index)) continue;
    const disabled = disabledAbove || (index !== null && conditionMet(declared.template, "disableWhen", context, index));
    const parm = panelParmOf(declared, context.nodeType.type, context.held, context.problems, disabled);
    context.parms.push(parm);
    if (declared.countOf !== null) {
      rows.push({ kind: "count", parm });
    } else if (declared.tuple !== null) {
      addComponent(rows, declared.tuple, parm);
    } else {
      rows.push({ kind: "parm", parm });
    }
  }
  return rows;
}

/** The panel's view of one declared parm (a tuple component, a count and an instance parm included). */
function panelParmOf(
  declared: DeclaredParm,
  nodeType: NodeTypeRef,
  held: Readonly<Record<string, ParmValue>>,
  problems: readonly EditorProblem[],
  disabled: boolean,
): PanelParm {
  const { template } = declared;
  const parmProblems = problems.filter((problem) => namesParm(problem, template.name));
  if (!holdsValue(template)) return { ...buttonParm(template, parmProblems), readOnly: disabled, disabled };
  const readOnly = disabled || isFixedParm(nodeType, template.name);
  const parm = { ...panelParm(template, held[template.name] ?? template.default, readOnly, parmProblems), disabled };
  // A tuple's components share one row: no slider beside each.
  return declared.tuple === null ? parm : { ...parm, slider: null };
}

/** Adds a tuple component to the tuple row it continues, or starts that row (its label and help are the tuple's). */
function addComponent(rows: PanelRow[], tuple: { readonly name: string; readonly color: boolean }, parm: PanelParm): void {
  const { name, color } = tuple;
  const last = rows[rows.length - 1];
  if (last?.kind === "tuple" && last.name === name) {
    const parms = [...last.parms, parm];
    rows[rows.length - 1] = { ...last, parms, severity: worstOf(parms) };
    return;
  }
  // A template without a label labels its components with their own names (`tx`): the row takes the tuple's.
  const label = parm.label === parm.name ? name : parm.label;
  rows.push({ kind: "tuple", name, label, help: parm.help, severity: parm.severity, parms: [parm], color });
}

function worstOf(parms: readonly PanelParm[]): ProblemSeverity | null {
  if (parms.some((parm) => parm.severity === "error")) return "error";
  return parms.some((parm) => parm.severity === "warning") ? "warning" : null;
}

function namesParm(problem: EditorProblem, parm: string): boolean {
  return "parm" in problem && problem.parm === parm;
}

/**
 * The multi-input's rows, its wires in order (flat input indices from `first`
 * on), each but the first movable up and each but the last movable down. A
 * multi-input with no wires gets one empty row so the panel still shows it.
 */
function multiInputRows(graph: Graph, path: Path, first: number, port: MultiInputPort): PanelInput[] {
  const min = port.min ?? 0;
  const help = port.help ?? null;
  const sources: OutputRef[] = [];
  let source = sourceOf(graph, path, first);
  while (source !== null) {
    sources.push(source);
    source = sourceOf(graph, path, first + sources.length);
  }
  if (sources.length === 0) {
    const label = port.label ?? `Input ${first}`;
    return [{ index: first, label, help, required: min > 0, source: null, multi: true, canMoveUp: false, canMoveDown: false }];
  }
  return sources.map((source, position) => ({
    index: first + position,
    label: port.label === undefined ? `Input ${first + position}` : `${port.label} ${position + 1}`,
    help,
    required: position < min,
    source,
    multi: true,
    canMoveUp: position > 0,
    canMoveDown: position < sources.length - 1,
  }));
}

/** A button: drawn as a button, holding nothing (ADR 0026). */
function buttonParm(template: ButtonParmTemplate, problems: readonly EditorProblem[]): PanelParm {
  return {
    name: template.name,
    label: template.label ?? template.name,
    kind: "button",
    value: null,
    expression: null,
    multiline: false,
    menu: [],
    hostMenu: null,
    file: false,
    nodeTypes: null,
    slider: null,
    severity: worstSeverity(problems),
    problems,
    help: template.help ?? null,
    readOnly: false,
    disabled: false,
  };
}

function panelParm(template: ValueParmTemplate, value: ParmValue, readOnly: boolean, problems: readonly EditorProblem[]): PanelParm {
  const expression = isExpression(value) ? value.expr : null;
  return {
    name: template.name,
    label: template.label ?? template.name,
    kind: template.type,
    value,
    expression,
    multiline: template.type === "string" && template.multiline === true,
    menu: template.type === "menu" ? menuOptions(template, value) : [],
    hostMenu: template.type === "string" ? (template.menu ?? null) : null,
    file: template.type === "string" && template.file === true,
    nodeTypes: template.type === "node" ? (template.nodeTypes ?? null) : null,
    slider: readOnly || expression !== null ? null : sliderOf(template, value),
    severity: worstSeverity(problems),
    problems,
    help: template.help ?? null,
    readOnly,
    disabled: false,
  };
}

/**
 * The slider of an int or float parm, or null for other kinds. The range is
 * the template's `range`; without one it is 0–1 for a float (0–10 for an int)
 * when the default lies there, otherwise 0 to twice the default (Houdini's
 * defaults, stretched to fit larger or negative defaults). The range always
 * grows to take in the current value, so the thumb never sits pinned at an end
 * for a value typed outside it. An int steps by 1, a float by a hundredth of
 * the range.
 */
export function sliderOf(template: ValueParmTemplate, value: ParmValue): PanelSlider | null {
  if (template.type !== "int" && template.type !== "float") return null;
  let [min, max] = template.range ?? defaultRange(template.type, template.default);
  if (typeof value === "number" && Number.isFinite(value)) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (template.type === "int") {
    min = Math.floor(min);
    max = Math.ceil(max);
  }
  if (max <= min) max = min + 1;
  return { min, max, step: template.type === "int" ? 1 : (max - min) / FLOAT_SLIDER_STEPS };
}

function defaultRange(kind: "int" | "float", fallback: ParmValue): readonly [number, number] {
  const top = kind === "int" ? 10 : 1;
  const value = typeof fallback === "number" && Number.isFinite(fallback) ? fallback : 0;
  if (value >= 0 && value <= top) return [0, top];
  return [Math.min(0, value * 2), Math.max(0, value * 2)];
}

function menuOptions(template: ValueParmTemplate, value: ParmValue): PanelMenuOption[] {
  const items = template.menuItems ?? [];
  const options: PanelMenuOption[] = [];
  items.forEach((token, index) => {
    options.push({ token, label: template.menuLabels?.[index] ?? token, valid: true });
  });
  // An expression is no token: the menu offers only its items to replace it with.
  if (isExpression(value)) return options;
  if (!items.includes(String(value))) options.push({ token: String(value), label: String(value), valid: false });
  return options;
}

function sourceOf(graph: Graph, path: Path, input: number): OutputRef | null {
  const wire = graph.wires.find((candidate) => candidate.to.node === path && candidate.to.input === input);
  return wire === undefined ? null : wire.from;
}

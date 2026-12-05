import {
  getNodeType,
  nameOf,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type ParmKind,
  type ParmTemplate,
  type ParmValue,
  type Path,
  type Problem,
} from "@lovely-nodes/core";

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
  readonly value: ParmValue;
  /** Empty unless `kind` is `menu`. */
  readonly menu: readonly PanelMenuOption[];
};

export type PanelInput = {
  readonly index: number;
  readonly label: string;
  readonly required: boolean;
  /** The output wired into this input, or null when it is empty. */
  readonly source: OutputRef | null;
};

/** Everything the Parameter panel shows for one node, as plain data. */
export type ParmPanelModel = {
  readonly path: Path;
  readonly name: string;
  readonly nodeType: NodeTypeRef;
  /** False when the node's type is not registered: no parms or inputs can be shown. */
  readonly known: boolean;
  readonly display: boolean;
  readonly bypass: boolean;
  readonly inputs: readonly PanelInput[];
  readonly parms: readonly PanelParm[];
  readonly problems: readonly Problem[];
};

/**
 * The panel for the node at `path`, generated from its type's parm templates,
 * or null when there is no such node. `problems` is `validate`'s output; only
 * the node's own problems are kept.
 */
export function parmPanelModel(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path | null,
  problems: readonly Problem[],
): ParmPanelModel | null {
  if (path === null) return null;
  const node = graph.nodes[path];
  if (node === undefined) return null;
  const nodeType = getNodeType(types, node.type);

  const inputs: PanelInput[] = [];
  const parms: PanelParm[] = [];
  if (nodeType !== undefined) {
    const required = nodeType.minInputs ?? nodeType.inputs.length;
    nodeType.inputs.forEach((port, index) => {
      inputs.push({
        index,
        label: port.label ?? `Input ${index}`,
        required: index < required,
        source: sourceOf(graph, path, index),
      });
    });
    for (const template of nodeType.parms) {
      parms.push(panelParm(template, node.parms[template.name] ?? template.default));
    }
  }

  return {
    path,
    name: nameOf(path),
    nodeType: node.type,
    known: nodeType !== undefined,
    display: node.flags.display === true,
    bypass: node.flags.bypass === true,
    inputs,
    parms,
    problems: problems.filter((problem) => problem.path === path),
  };
}

function panelParm(template: ParmTemplate, value: ParmValue): PanelParm {
  return {
    name: template.name,
    label: template.label ?? template.name,
    kind: template.type,
    value,
    menu: template.type === "menu" ? menuOptions(template, value) : [],
  };
}

function menuOptions(template: ParmTemplate, value: ParmValue): PanelMenuOption[] {
  const items = template.menuItems ?? [];
  const options: PanelMenuOption[] = [];
  items.forEach((token, index) => {
    options.push({ token, label: template.menuLabels?.[index] ?? token, valid: true });
  });
  if (!items.includes(String(value))) options.push({ token: String(value), label: String(value), valid: false });
  return options;
}

function sourceOf(graph: Graph, path: Path, input: number): OutputRef | null {
  const wire = graph.wires.find((candidate) => candidate.to.node === path && candidate.to.input === input);
  return wire === undefined ? null : wire.from;
}

import {
  getNodeType,
  nameOf,
  portsOf,
  type Graph,
  type MultiInputPort,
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
  const ports = portsOf(node, types);

  const inputs: PanelInput[] = [];
  const parms: PanelParm[] = [];
  if (ports !== undefined) {
    const required = ports.minInputs ?? ports.inputs.length;
    ports.inputs.forEach((port, index) => {
      inputs.push({
        index,
        label: port.label ?? `Input ${index}`,
        required: index < required,
        source: sourceOf(graph, path, index),
        multi: false,
        canMoveUp: false,
        canMoveDown: false,
      });
    });
    if (ports.multiInput !== undefined) inputs.push(...multiInputRows(graph, path, ports.inputs.length, ports.multiInput));
  }
  if (nodeType !== undefined) {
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

/**
 * The multi-input's rows, its wires in order (flat input indices from `first`
 * on), each but the first movable up and each but the last movable down. A
 * multi-input with no wires gets one empty row so the panel still shows it.
 */
function multiInputRows(graph: Graph, path: Path, first: number, port: MultiInputPort): PanelInput[] {
  const min = port.min ?? 0;
  const sources: OutputRef[] = [];
  let source = sourceOf(graph, path, first);
  while (source !== null) {
    sources.push(source);
    source = sourceOf(graph, path, first + sources.length);
  }
  if (sources.length === 0) {
    const label = port.label ?? `Input ${first}`;
    return [{ index: first, label, required: min > 0, source: null, multi: true, canMoveUp: false, canMoveDown: false }];
  }
  return sources.map((source, position) => ({
    index: first + position,
    label: port.label === undefined ? `Input ${first + position}` : `${port.label} ${position + 1}`,
    required: position < min,
    source,
    multi: true,
    canMoveUp: position > 0,
    canMoveDown: position < sources.length - 1,
  }));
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

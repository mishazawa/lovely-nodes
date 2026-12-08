import type { Command, ParmSet } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { declaredParm, instanceParms, isValidCount, multiparmCount } from "./declared-parms.js";
import { isExpression, type Graph, type ParmValue } from "./graph.js";
import { getNodeType, holdsValue, type MultiParmTemplate, type NodeTypeRegistry } from "./node-type.js";
import { outOfHardRange, outOfRangeFields } from "./hard-range.js";
import { isValueOfKind } from "./parms.js";
import { isFixedParm } from "./subnet.js";

/**
 * Sets one parm the node's type declares, to a value of the declared kind or an
 * expression (whose kind is not checked); a parm fixed at creation and a button
 * (which holds nothing, ADR 0026) are refused, and so is a plain number past a
 * locked end of the parm's range (ADR 0035). The declared parms include tuple
 * components and multiparm instances (ADR 0029, `declaredParms`).
 *
 * A multiparm's count takes a whole number from 0 up, never an expression:
 * raising it adds the new instances' parms with their defaults, lowering it drops
 * the parms of the instances past it (references to them dangle). The inverse
 * sets the count back, then each dropped parm to its value.
 *
 * A parm the node already holds but its type does not declare (the node's type is
 * unknown, or the parm was kept from a file) may be set to any value: there is no
 * template to check it against, and the inverses of rename and reparent set such
 * parms back to their old expression text (ADR 0023).
 */
export function setParm(graph: Graph, command: ParmSet, types: NodeTypeRegistry): CommandResult {
  const { path, parm, value } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });

  const nodeType = getNodeType(types, node.type);
  const declared = nodeType === undefined ? undefined : declaredParm(nodeType, node.parms, parm);
  const template = declared?.template;
  const held = node.parms[parm];

  let previous: ParmValue;
  if (template === undefined) {
    if (held === undefined) {
      if (nodeType === undefined) return refuse({ type: "unknown-node-type", nodeType: node.type });
      return refuse({ type: "undeclared-parm", nodeType: node.type, parm });
    }
    previous = held;
  } else {
    if (!holdsValue(template)) return refuse({ type: "parm-is-button", parm });
    if (isFixedParm(node.type, parm)) return refuse({ type: "parm-fixed", path, parm });
    if (!isExpression(value) && !isValueOfKind(value, template.type)) return refuse({ type: "wrong-parm-kind", parm, expected: template.type });
    if (typeof value === "number" && outOfHardRange(template, value)) return refuse({ type: "parm-out-of-range", ...outOfRangeFields(template, value) });
    // Every declared parm is stored from creation on; the default covers a hand-built graph.
    previous = held ?? template.default;
  }

  if (declared?.countOf != null) return setCount(graph, command, declared.countOf, previous);

  return {
    ok: true,
    graph: {
      nodes: { ...graph.nodes, [path]: { ...node, parms: { ...node.parms, [parm]: value } } },
      wires: graph.wires,
    },
    inverse: [{ type: "parm/set", path, parm, value: previous }],
    events: [{ type: "parm:changed", path, parm, value, previous }],
  };
}

/** `parm/set` of a multiparm's count: adds or drops instances at the end (ADR 0029). */
function setCount(graph: Graph, command: ParmSet, multi: MultiParmTemplate, previous: ParmValue): CommandResult {
  const { path, parm, value } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });
  if (isExpression(value)) return refuse({ type: "wrong-parm-kind", parm, expected: "int" });
  if (!isValidCount(value)) return refuse({ type: "parm-out-of-range", parm, value: Number(value), min: 0 });
  const before = multiparmCount(multi, node.parms);
  const parms: Record<string, ParmValue> = { ...node.parms, [parm]: value };
  const restore: Command[] = [];
  for (let index = value + 1; index <= before; index++) {
    for (const dropped of instanceParms(multi, index)) {
      const name = dropped.template.name;
      const old = parms[name];
      delete parms[name];
      if (old !== undefined && holdsValue(dropped.template)) restore.push({ type: "parm/set", path, parm: name, value: old });
    }
  }
  for (let index = before + 1; index <= value; index++) {
    for (const added of instanceParms(multi, index)) {
      if (holdsValue(added.template)) parms[added.template.name] = added.template.default;
    }
  }
  return {
    ok: true,
    graph: { nodes: { ...graph.nodes, [path]: { ...node, parms } }, wires: graph.wires },
    inverse: [{ type: "parm/set", path, parm, value: previous }, ...restore],
    events: [{ type: "parm:changed", path, parm, value, previous }],
  };
}

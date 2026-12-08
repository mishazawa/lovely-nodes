import type { ParmSet } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { isExpression, type Graph, type ParmValue } from "./graph.js";
import { getNodeType, holdsValue, type NodeTypeRegistry } from "./node-type.js";
import { isValueOfKind } from "./parms.js";
import { isFixedParm } from "./subnet.js";

/**
 * Sets one parm the node's type declares, to a value of the declared kind or an
 * expression (whose kind is not checked); a parm fixed at creation and a button
 * (which holds nothing, ADR 0026) are refused.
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
  const template = nodeType?.parms.find((candidate) => candidate.name === parm);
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
    // Every declared parm is stored from creation on; the default covers a hand-built graph.
    previous = held ?? template.default;
  }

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

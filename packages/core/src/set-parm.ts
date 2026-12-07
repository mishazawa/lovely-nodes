import type { ParmSet } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { isExpression, type Graph } from "./graph.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { isValueOfKind } from "./parms.js";
import { isFixedParm } from "./subnet.js";

/**
 * Sets one parm the node's type declares, to a value of the declared kind or an
 * expression (whose kind is not checked); a parm fixed at creation is refused.
 */
export function setParm(graph: Graph, command: ParmSet, types: NodeTypeRegistry): CommandResult {
  const { path, parm, value } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });

  const nodeType = getNodeType(types, node.type);
  if (nodeType === undefined) return refuse({ type: "unknown-node-type", nodeType: node.type });

  const template = nodeType.parms.find((candidate) => candidate.name === parm);
  if (template === undefined) return refuse({ type: "undeclared-parm", nodeType: node.type, parm });
  if (isFixedParm(node.type, parm)) return refuse({ type: "parm-fixed", path, parm });
  if (!isExpression(value) && !isValueOfKind(value, template.type)) return refuse({ type: "wrong-parm-kind", parm, expected: template.type });

  // Every declared parm is stored from creation on; the default covers a hand-built graph.
  const previous = node.parms[parm] ?? template.default;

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

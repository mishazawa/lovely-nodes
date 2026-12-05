import type { NodeCreate } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph } from "./graph.js";
import { baseNameOfType, freeName } from "./naming.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { fillParms } from "./parms.js";
import { ROOT, childPath, isValidName, nameOf, parentOf, type Path } from "./path.js";

function siblingNames(graph: Graph, parent: Path): Set<string> {
  const names = new Set<string>();
  for (const path of Object.keys(graph.nodes)) {
    if (parentOf(path) === parent) names.add(nameOf(path));
  }
  return names;
}

export function createNode(graph: Graph, command: NodeCreate, types: NodeTypeRegistry): CommandResult {
  const nodeType = getNodeType(types, command.nodeType);
  if (nodeType === undefined) return refuse({ type: "unknown-node-type", nodeType: command.nodeType });

  // Subnets come later: until then the root is the only network.
  if (command.parent !== ROOT) {
    if (Object.hasOwn(graph.nodes, command.parent)) {
      return refuse({ type: "parent-not-network", path: command.parent });
    }
    return refuse({ type: "path-not-found", path: command.parent });
  }

  if (command.name !== undefined && !isValidName(command.name)) {
    return refuse({ type: "malformed-name", name: command.name });
  }

  const filled = fillParms(nodeType, command.parms ?? {});
  if (!filled.ok) return refuse(filled.error);

  const taken = siblingNames(graph, command.parent);
  const name =
    command.name === undefined
      ? freeName(baseNameOfType(command.nodeType), taken, true)
      : freeName(command.name, taken, false);
  const path = childPath(command.parent, name);

  return {
    ok: true,
    graph: {
      nodes: { ...graph.nodes, [path]: { type: command.nodeType, parms: filled.parms, flags: {} } },
      wires: graph.wires,
    },
    inverse: [{ type: "node/delete", path }],
    events: [{ type: "node:created", path, nodeType: command.nodeType }],
  };
}

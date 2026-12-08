import type { Command, NodeCreate } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { moveDisplayTo, takesDisplayOnArrival } from "./display.js";
import { isDot } from "./dot.js";
import type { GraphEvent } from "./event.js";
import { FLAG_NAMES, normalizeFlags, withFlag } from "./flags.js";
import type { Graph, GraphNode } from "./graph.js";
import { baseNameOfType, freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { fillParms } from "./parms.js";
import { checkSubnetParms, isSubnet } from "./subnet.js";
import { ROOT, childPath, isValidName, nameOf, type Path } from "./path.js";

/**
 * Creates a node in the root or a subnet: auto-named or suffixed, every parm filled from
 * the type's defaults; a subnet's port counts must be at least their minimum.
 * The first node in a network gets display; `flags.display` takes it from the sibling holding it.
 * Dots are skipped: a dot never gets display, and the first other node in a network of
 * dots does. A dot created with a flag is refused.
 */
export function createNode(graph: Graph, command: NodeCreate, types: NodeTypeRegistry): CommandResult {
  const nodeType = getNodeType(types, command.nodeType);
  if (nodeType === undefined) return refuse({ type: "unknown-node-type", nodeType: command.nodeType });

  // A network is the root or a subnet.
  if (command.parent !== ROOT) {
    const parent = graph.nodes[command.parent];
    if (parent === undefined) return refuse({ type: "path-not-found", path: command.parent });
    if (!isSubnet(parent)) return refuse({ type: "parent-not-network", path: command.parent });
  }

  if (command.name !== undefined && !isValidName(command.name)) {
    return refuse({ type: "malformed-name", name: command.name });
  }

  const filled = fillParms(nodeType, command.parms ?? {});
  if (!filled.ok) return refuse(filled.error);
  if (isSubnet({ type: command.nodeType })) {
    const outOfRange = checkSubnetParms(filled.parms);
    if (outOfRange !== undefined) return refuse(outOfRange);
  }

  const siblings = nodesIn(graph, command.parent);
  const taken = new Set(siblings.map(nameOf));
  const name =
    command.name === undefined
      ? freeName(baseNameOfType(command.nodeType), taken, true)
      : freeName(command.name, taken, false);
  const path = childPath(command.parent, name);

  const requested = normalizeFlags(command.flags ?? {});
  if (isDot({ type: command.nodeType })) {
    const flag = FLAG_NAMES.find((name) => requested[name] === true);
    if (flag !== undefined) return refuse({ type: "flag-on-dot", path, flag });
  }
  // Display is added below, together with clearing it on the siblings.
  const node: GraphNode = { type: command.nodeType, parms: filled.parms, flags: withFlag(requested, "display", false) };
  let nodes: Record<Path, GraphNode> = { ...graph.nodes, [path]: node };
  const events: GraphEvent[] = [{ type: "node:created", path, nodeType: command.nodeType }];
  const inverse: Command[] = [{ type: "node/delete", path }];

  if (requested.display === true || takesDisplayOnArrival(graph, command.parent, node)) {
    const moved = moveDisplayTo({ nodes, wires: graph.wires }, path);
    nodes = moved.nodes;
    events.push(...moved.events);
    if (moved.previous !== undefined) {
      inverse.push({ type: "flag/set", path: moved.previous, flag: "display", value: true });
    }
  }
  for (const flag of FLAG_NAMES) {
    if (flag !== "display" && requested[flag] === true) events.push({ type: "flag:changed", path, flag, value: true });
  }

  return { ok: true, graph: { nodes, wires: graph.wires }, inverse, events };
}

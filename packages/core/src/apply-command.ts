import type { Command } from "./command.js";
import type { CommandResult } from "./command-result.js";
import { connectWire } from "./connect-wire.js";
import { createNode } from "./create-node.js";
import { deleteNode } from "./delete-node.js";
import { renameNode } from "./rename-node.js";
import { reparentNode } from "./reparent-node.js";
import { disconnectWire } from "./disconnect-wire.js";
import { reorderWire } from "./reorder-wire.js";
import { setFlag } from "./set-flag.js";
import { setParm } from "./set-parm.js";
import { insertInstance, removeInstance } from "./multiparm-commands.js";
import type { Graph } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";

/**
 * Applies one command. Pure: returns a new graph (sharing unchanged parts),
 * the commands that undo it and the events it caused. Never throws on a bad command.
 */
export function applyCommand(graph: Graph, command: Command, types: NodeTypeRegistry): CommandResult {
  switch (command.type) {
    case "node/create":
      return createNode(graph, command, types);
    case "node/delete":
      return deleteNode(graph, command, types);
    case "node/rename":
      return renameNode(graph, command, types);
    case "node/reparent":
      return reparentNode(graph, command, types);
    case "wire/connect":
      return connectWire(graph, command, types);
    case "wire/disconnect":
      return disconnectWire(graph, command, types);
    case "wire/reorder":
      return reorderWire(graph, command, types);
    case "parm/set":
      return setParm(graph, command, types);
    case "multiparm/insert":
      return insertInstance(graph, command, types);
    case "multiparm/remove":
      return removeInstance(graph, command, types);
    case "flag/set":
      return setFlag(graph, command);
  }
}

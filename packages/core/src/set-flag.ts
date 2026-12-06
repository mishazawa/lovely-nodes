import type { FlagSet } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { moveDisplayTo } from "./display.js";
import { isDot } from "./dot.js";
import { withFlag } from "./flags.js";
import type { Graph } from "./graph.js";

/**
 * Sets or clears a flag. Display is exclusive per network: setting it clears it on the
 * siblings, and it cannot be cleared, only moved. A dot takes no flag at all, so any
 * `flag/set` on one is refused.
 */
export function setFlag(graph: Graph, command: FlagSet): CommandResult {
  const { path, flag, value } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });
  if (isDot(node)) return refuse({ type: "flag-on-dot", path, flag });

  if (flag === "display") {
    if (!value) return refuse({ type: "display-cannot-be-cleared", path });
    const moved = moveDisplayTo(graph, path);
    return {
      ok: true,
      graph: { nodes: moved.nodes, wires: graph.wires },
      // With no previous holder the node already had display, and setting it again is a no-op.
      inverse: [{ type: "flag/set", path: moved.previous ?? path, flag: "display", value: true }],
      events: moved.events,
    };
  }

  const old = node.flags[flag] === true;
  if (old === value) {
    return { ok: true, graph, inverse: [{ type: "flag/set", path, flag, value: old }], events: [] };
  }
  return {
    ok: true,
    graph: {
      nodes: { ...graph.nodes, [path]: { ...node, flags: withFlag(node.flags, flag, value) } },
      wires: graph.wires,
    },
    inverse: [{ type: "flag/set", path, flag, value: old }],
    events: [{ type: "flag:changed", path, flag, value }],
  };
}

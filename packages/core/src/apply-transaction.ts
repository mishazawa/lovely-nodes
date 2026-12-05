import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import type { CommandResult } from "./command-result.js";
import type { GraphEvent } from "./event.js";
import type { Graph } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";

/** Same shape as a single command's result: the whole transaction succeeds or fails. */
export type TransactionResult = CommandResult;

/**
 * Applies commands in order as one all-or-nothing unit. Pure and never throws:
 * if any command fails, the result is that error, with no graph and no events.
 * The inverse is every command's inverse, concatenated in reverse order.
 */
export function applyTransaction(
  graph: Graph,
  commands: readonly Command[],
  types: NodeTypeRegistry,
): TransactionResult {
  let current = graph;
  const inverses: (readonly Command[])[] = [];
  const events: GraphEvent[] = [];

  for (const command of commands) {
    const result = applyCommand(current, command, types);
    if (!result.ok) return result;
    current = result.graph;
    inverses.push(result.inverse);
    events.push(...result.events);
  }

  const inverse: Command[] = [];
  for (let index = inverses.length - 1; index >= 0; index--) {
    inverse.push(...(inverses[index] ?? []));
  }

  return { ok: true, graph: current, inverse, events };
}

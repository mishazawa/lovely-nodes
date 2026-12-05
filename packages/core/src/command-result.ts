import type { Command } from "./command.js";
import type { CommandError } from "./command-error.js";
import type { GraphEvent } from "./event.js";
import type { Graph } from "./graph.js";

export type CommandResult =
  | {
      readonly ok: true;
      readonly graph: Graph;
      /** Commands that, applied in order, restore the original graph. */
      readonly inverse: readonly Command[];
      readonly events: readonly GraphEvent[];
    }
  | { readonly ok: false; readonly error: CommandError };

export function refuse(error: CommandError): CommandResult {
  return { ok: false, error };
}

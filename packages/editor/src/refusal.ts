import type { CommandError } from "@lovely-nodes/core";
import type { Intent } from "./intents.js";

/** What the editor store was doing when core refused its transaction: the intent's type, or an undo or redo. */
export type RefusedAction = Intent["type"] | "undo" | "redo";

/**
 * A transaction the editor store planned and core refused. Plain data. The
 * expected answers (an intent refused while a gesture runs, a step that
 * refuses on its own, such as a collapse of a loop) are not refusals of core
 * and are not reported: their message is enough.
 */
export type Refusal = {
  readonly action: RefusedAction;
  /** The message the notification carries, the same one the view shows. */
  readonly message: string;
  /** Why core refused the transaction. */
  readonly error: CommandError;
};

export type RefusalListener = (refusal: Refusal) => void;

/** Hands `refusal` to `listener`, or writes it to the console when there is none, so nothing goes silent by default. */
export function reportRefusal(refusal: Refusal, listener: RefusalListener | undefined): void {
  if (listener !== undefined) {
    listener(refusal);
    return;
  }
  console.warn(`lovely-nodes: ${refusal.message} (${refusal.action})`, refusal.error);
}

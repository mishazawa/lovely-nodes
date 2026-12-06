import type { NodeTypeRegistry, Path, Store } from "@lovely-nodes/core";
import type { EditorHistory } from "./editor-history.js";
import { panelEditCommands } from "./parm-edit.js";

/**
 * When a slider drag changes the graph: `"live"` dispatches `parm/set` on
 * every step, `"release"` only once when the slider is let go (Houdini's Auto
 * Update / On Mouse Up). Either way the drag is one history entry.
 */
export type ParmUpdate = "live" | "release";

export const DEFAULT_PARM_UPDATE: ParmUpdate = "live";

/** The history key that merges every step of a drag on one parm into one entry. */
export function parmEntryKey(path: Path, parm: string): string {
  return `parm:${path}/${parm}`;
}

export type ParmSliderDragOptions = {
  readonly store: Store;
  readonly history: EditorHistory;
  readonly types: NodeTypeRegistry;
  readonly path: Path;
  readonly parm: string;
  readonly mode: ParmUpdate;
};

export type ParmSliderDrag = {
  /** The slider moved to `input` (the text of its value). */
  readonly step: (input: string) => void;
  /** The slider was let go: dispatches the pending value in release mode and closes the entry. Safe to call twice. */
  readonly release: () => void;
  /**
   * Drops the drag (Esc): takes back what live mode dispatched, dispatches
   * nothing in release mode, and leaves no history entry. Ignored after `release`.
   */
  readonly cancel: () => void;
};

/**
 * Starts a slider drag on one parm: opens the keyed history entry
 * `parm:<path>/<parm>`, so every dispatch until `release` undoes as one step,
 * back to the value before the drag.
 */
export function startParmSliderDrag(options: ParmSliderDragOptions): ParmSliderDrag {
  const { store, history, types, path, parm, mode } = options;
  history.open(parmEntryKey(path, parm));
  let pending: string | null = null;
  let released = false;

  function apply(input: string): void {
    const commands = panelEditCommands(store.getGraph(), types, path, { kind: "parm", parm, input });
    if (commands === null) return;
    const result = history.dispatch(commands);
    if (!result.ok) console.warn("lovely-nodes: slider edit refused", result.error);
  }

  return {
    step(input) {
      if (released) return;
      if (mode === "live") apply(input);
      else pending = input;
    },
    release() {
      if (released) return;
      released = true;
      if (pending !== null) apply(pending);
      history.close();
    },
    cancel() {
      if (released) return;
      released = true;
      if (!history.discard()) console.warn("lovely-nodes: could not take back a cancelled parm drag");
    },
  };
}

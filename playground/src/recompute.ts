import type { Graph, Path } from "@lovely-nodes/core";

/**
 * The playground's "Sliders update" setting (Houdini's Auto Update / On Mouse
 * Up): the editor always changes the parm while a slider is dragged; this only
 * decides when the playground recomputes the command. `"live"` on every
 * change, `"release"` once the drag is over.
 */
export type SliderUpdate = "live" | "release";

/** What the command was last computed from. */
export type Computed = {
  readonly graph: Graph;
  readonly network: Path;
};

/** What a notification of the editor store says, as far as recomputing goes. */
export type Shown = Computed & {
  /** True while a gesture runs (a drag in the network, a slider or ladder): the change is not committed. */
  readonly gestureRuns: boolean;
};

/**
 * Whether to recompute the command now. Only a graph or current network that
 * differs from the last computed one needs it. In `"release"` mode nothing is
 * recomputed while a gesture runs; the committed notification that ends it
 * then recomputes, because its graph differs from the last computed one.
 */
export function recomputeNow(mode: SliderUpdate, shown: Shown, last: Computed): boolean {
  if (mode === "release" && shown.gestureRuns) return false;
  return shown.graph !== last.graph || shown.network !== last.network;
}

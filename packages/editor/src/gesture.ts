import type { Command, Graph, Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, type Scene, type Selection, type WireDraft } from "./scene.js";

/** What the pointer is dragging, between pointer down and pointer up. */
export type Drag =
  | { readonly kind: "node"; readonly path: Path; /** Pointer minus the node's position at grab time. */ readonly offset: Point }
  | { readonly kind: "wire"; readonly draft: WireDraft };

/** Editor-side interaction state of the network view. */
export type GestureState = {
  readonly selection: Selection;
  readonly drag: Drag | null;
};

export const IDLE: GestureState = { selection: EMPTY_SELECTION, drag: null };

/** What a gesture step reads; `scene` must be the one currently drawn. */
export type GestureContext = {
  readonly graph: Graph;
  readonly scene: Scene;
  readonly layout: Layout;
};

/**
 * The outcome of one gesture step. `transaction` is what the view dispatches
 * through the editor history as one entry, or null when the graph stays as it is.
 */
export type GestureResult = {
  readonly state: GestureState;
  readonly layout: Layout;
  readonly transaction: readonly Command[] | null;
};

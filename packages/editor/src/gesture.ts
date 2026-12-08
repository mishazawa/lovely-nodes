import type { Command, Graph, InputRef, NodeTypeRegistry, Path, Wire } from "@lovely-nodes/core";
import type { BoxesAndNotes, NetworkItemRef } from "./boxes-notes.js";
import type { Point } from "./geometry.js";
import type { HoldAction } from "./keymap.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, type InsertTarget, type Scene, type Selection, type WireDraft } from "./scene.js";
import type { ShakenLoose } from "./shake-loose.js";
import type { ShakeOptions, ShakeTracker } from "./shake.js";

/** How a box or click combines with the selection: Shift adds, Cmd (Ctrl off macOS) removes. */
export type SelectMode = "replace" | "add" | "remove";

/** What the pointer is dragging, between pointer down and pointer up. */
export type Drag =
  | {
      readonly kind: "nodes";
      /** The nodes that move together: the selection when the press landed on it. */
      readonly paths: readonly Path[];
      /** Where the press landed. */
      readonly origin: Point;
      /** The moving nodes' positions at the press. */
      readonly start: Layout;
      /**
       * The node to select alone when the button comes up without a move: a
       * plain press on a node of a larger selection keeps the set for a drag,
       * and a plain click selects just that node. Null otherwise.
       */
      readonly clickSelects: Path | null;
      readonly moved: boolean;
      /**
       * True when the drag may end in a drop onto a wire (`canDropOntoWire`);
       * never for an Alt+drag duplicate.
       */
      readonly insertable: boolean;
      /** The wire the node would be inserted into if released now, drawn highlighted. */
      readonly insert: InsertTarget | null;
      /**
       * The shake detector's state; absent for a drag that cannot shake
       * nodes loose (an Alt+drag duplicate).
       */
      readonly shake?: ShakeTracker;
      /**
       * Set once a shake took the dragged nodes out of their chain: the
       * disconnects and heal to dispatch on release, and the graph drawn
       * until then. Absent or null before.
       */
      readonly loose?: ShakenLoose | null;
    }
  | { readonly kind: "wire"; readonly draft: WireDraft }
  | {
      /** A network box or sticky note being moved (a box takes its nodes and notes) or resized. */
      readonly kind: "item";
      readonly item: NetworkItemRef;
      readonly mode: "move" | "resize";
      readonly origin: Point;
      /** Boxes and notes at the press; the drag is applied to these. */
      readonly startBoxes: BoxesAndNotes;
      /** Positions of the box's nodes at the press (empty for a note or a resize). */
      readonly start: Layout;
      readonly moved: boolean;
    }
  | {
      readonly kind: "box";
      readonly origin: Point;
      readonly pointer: Point;
      readonly mode: SelectMode;
      /** The selection when the box started; the box's nodes are combined with it. */
      readonly base: Selection;
    }
  | {
      /** The knife (hold key `knife`): a free-hand stroke cutting the wires it crosses. */
      readonly kind: "knife";
      /** The stroke so far, in network space, from the press on. */
      readonly stroke: readonly Point[];
      /** Input ends of the wires the stroke has crossed so far, in the order it crossed them. */
      readonly cut: readonly InputRef[];
    }
  | {
      /** The wire stroke (hold key `wireStroke`): a free-hand stroke wiring the nodes it visits. */
      readonly kind: "wireStroke";
      /** The stroke so far, in network space, from the press on. */
      readonly stroke: readonly Point[];
      /** The nodes whose box the stroke has crossed, in visit order, each once. */
      readonly visited: readonly Path[];
      /** The wires releasing now would make (`planWireStroke`), drawn dashed. */
      readonly wires: readonly Wire[];
    }
  | {
      /** Alt+press on a wire: releasing inserts a dot into it at `point` (`dotOnWire`). */
      readonly kind: "dot";
      /** Where the press landed, in network space: where the dot goes. */
      readonly point: Point;
    };

/** Editor-side interaction state of the network view. */
export type GestureState = {
  readonly selection: Selection;
  readonly drag: Drag | null;
  /**
   * A network box or sticky note selected instead of nodes (Delete removes it).
   * Any state built without it has none selected.
   */
  readonly item?: NetworkItemRef | null;
  /**
   * The hold key down right now (`knife` or `wireStroke`, see the keymap), or
   * none. While `knife` or `wireStroke` is held a press starts that stroke
   * wherever it lands.
   */
  readonly hold?: HoldAction | null;
};

export const IDLE: GestureState = { selection: EMPTY_SELECTION, drag: null };

/** The modifier keys a pointer press reads. `command` is Cmd on macOS (metaKey); Ctrl counts too. */
export type Modifiers = {
  readonly shift: boolean;
  readonly command: boolean;
};

export const NO_MODIFIERS: Modifiers = { shift: false, command: false };

/** Shift adds, Cmd removes (Cmd wins when both are held), neither replaces. */
export function selectMode(modifiers: Modifiers): SelectMode {
  if (modifiers.command) return "remove";
  if (modifiers.shift) return "add";
  return "replace";
}

/** What a gesture step reads; `scene` must be the one currently drawn. */
export type GestureContext = {
  readonly graph: Graph;
  readonly scene: Scene;
  readonly layout: Layout;
  /** Network boxes and sticky notes; dropped nodes join and leave them. None when absent. */
  readonly boxes?: BoxesAndNotes;
  /** Node types, for the port choice of a drop onto a wire; without them a dragged node only moves. */
  readonly types?: NodeTypeRegistry;
  /** When a node drag counts as a shake; `DEFAULT_SHAKE` when absent. */
  readonly shake?: ShakeOptions;
};

/**
 * The outcome of one gesture step. `transaction` is what the view dispatches
 * through the editor history as one entry, or null when the graph stays as it is.
 */
export type GestureResult = {
  readonly state: GestureState;
  readonly layout: Layout;
  readonly transaction: readonly Command[] | null;
  /** New boxes and notes; absent when the step leaves them as they were. */
  readonly boxes?: BoxesAndNotes;
};

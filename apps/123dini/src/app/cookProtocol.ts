// The messages between the main thread and the cook worker (ADR 0020). Plain data:
// graphs, geometry and buffers go by structured clone, the buffers transferred.
import type { Graph, Path } from "@lovely-nodes/core";
import type { ParmMenuItem } from "@lovely-nodes/editor";
import type { CookLog, CookProblem } from "../cook/index.js";
import type { Geometry } from "../geometry/index.js";
import type { MeshBuffers } from "../viewport/index.js";
import type { ButtonPress } from "./pressButton.js";
import type { SceneNotice } from "./sceneFile.js";

export type CookRequest =
  /**
   * Cook the display node of `network` and the spreadsheet's node; `fresh` sends everything
   * again, geometry and draw buffers. `scene` counts the scenes opened (New, Open): when it
   * changes, the locked nodes' frozen geometry is the old scene's and is dropped (ADR 0022).
   */
  | {
      readonly type: "cook";
      readonly id: number;
      readonly graph: Graph;
      readonly network: Path;
      readonly selected: Path | null;
      readonly fresh: boolean;
      readonly scene: number;
    }
  /** Cook one node and send its geometry with its draw buffers (a selector shows its input). */
  | { readonly type: "geometry"; readonly id: number; readonly graph: Graph; readonly path: Path }
  /** A button parm was pressed (File Cache's Save to Cache). */
  | { readonly type: "press"; readonly id: number; readonly graph: Graph; readonly press: ButtonPress }
  /** A file picked with a File node's Open File…: read it into the stash under its name. */
  | { readonly type: "import"; readonly id: number; readonly name: string; readonly text: string };

/**
 * A cooked geometry as the main thread gets it. `key` names the geometry object in the
 * worker: the same key is the same geometry. `geometry` is left out when the main
 * thread already has it from the last cook reply; `buffers` come with a display
 * geometry the viewport does not draw yet.
 */
export type SentGeometry = {
  readonly key: number;
  readonly geometry?: Geometry;
  readonly buffers?: MeshBuffers;
};

/** The group menus of one node's parms, by parm name (`groupMenu.ts`). */
export type NodeMenus = { readonly path: Path; readonly items: Readonly<Record<string, readonly ParmMenuItem[]>> };

export type CookReply = {
  readonly type: "cook";
  readonly id: number;
  /** The display node of the network, if it has one. */
  readonly display: Path | undefined;
  readonly displayGeometry: SentGeometry | undefined;
  /** The spreadsheet's node (ADR 0010) and its geometry. */
  readonly sheet: Path | undefined;
  /** The node whose geometry the spreadsheet shows: the sheet node, or what a dot or subnet stands for. */
  readonly sheetNode: Path | undefined;
  readonly sheetGeometry: SentGeometry | undefined;
  /** Problems and logs of both cooks together, each once. */
  readonly problems: readonly CookProblem[];
  readonly logs: readonly CookLog[];
  /** The templated nodes' wire (ADR 0022), `templateLines` of their geometries; left out when it is what was sent last. */
  readonly templateLines?: Float32Array;
  /** The group menus of the selected node, read when one opens. */
  readonly menus: NodeMenus | undefined;
};

export type GeometryReply = { readonly type: "geometry"; readonly id: number; readonly geometry: Geometry | undefined; readonly buffers: MeshBuffers | undefined };

export type PressReply = {
  readonly type: "press";
  readonly id: number;
  /** False for a button the app does not handle. */
  readonly handled: boolean;
  /** Why the press did nothing; empty when it worked. */
  readonly problems: readonly CookProblem[];
};

export type ImportReply = {
  readonly type: "import";
  readonly id: number;
  /** False when the file held no geometry at all. */
  readonly read: boolean;
  /** What was skipped while reading, or why nothing was read. */
  readonly problems: readonly string[];
};

/** Something the worker tells the app unasked: stored stash that could not be opened or written. */
export type WorkerNotice = { readonly type: "notice"; readonly notice: SceneNotice };

/** A request the worker could not answer: an exception escaped (a bug), reported instead of a reply. */
export type FailedReply = { readonly type: "failed"; readonly id: number; readonly message: string };

export type CookResponse = CookReply | GeometryReply | PressReply | ImportReply | FailedReply;
export type WorkerMessage = CookResponse | WorkerNotice;

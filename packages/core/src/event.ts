import type { FlagName, InputRef, OutputRef, ParmValue } from "./graph.js";
import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

/** Past-tense facts emitted by commands; enough to update a view without reading the graph. */
export type GraphEvent =
  | { readonly type: "node:created"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "node:deleted"; readonly path: Path }
  | {
      readonly type: "node:renamed";
      /** The node first, then every descendant, sorted by old path. */
      readonly renames: readonly { readonly from: Path; readonly to: Path }[];
    }
  | { readonly type: "wire:connected"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "wire:disconnected"; readonly from: OutputRef; readonly to: InputRef }
  | {
      readonly type: "parm:changed";
      readonly path: Path;
      readonly parm: string;
      readonly value: ParmValue;
      readonly previous: ParmValue;
    }
  | { readonly type: "flag:changed"; readonly path: Path; readonly flag: FlagName; readonly value: boolean };

/** What store listeners receive: command events plus the store's own `graph:replaced`. */
export type StoreEvent = GraphEvent | { readonly type: "graph:replaced" };

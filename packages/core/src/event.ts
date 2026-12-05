import type { FlagName, InputRef, OutputRef, ParmValue } from "./graph.js";
import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

/** Past-tense facts emitted by commands; enough to update a view without reading the graph. */
export type GraphEvent =
  | { readonly type: "node:created"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "node:deleted"; readonly path: Path }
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

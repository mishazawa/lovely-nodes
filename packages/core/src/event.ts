import type { InputRef, OutputRef } from "./graph.js";
import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

/** Past-tense facts emitted by commands; enough to update a view without reading the graph. */
export type GraphEvent =
  | { readonly type: "node:created"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "node:deleted"; readonly path: Path }
  | { readonly type: "wire:connected"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "wire:disconnected"; readonly from: OutputRef; readonly to: InputRef };

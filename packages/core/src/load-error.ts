import type { InputRef } from "./graph.js";
import type { Path } from "./path.js";

/**
 * Why a document was rejected; nothing is loaded when there is any.
 * `at` is a JSON Pointer (RFC 6901) into the document, e.g. `/nodes/~1in1/type`.
 */
export type LoadError =
  | { readonly type: "not-json" }
  | { readonly type: "wrong-format" }
  | { readonly type: "unknown-version" }
  | { readonly type: "newer-version"; readonly version: number }
  | { readonly type: "malformed"; readonly at: string; readonly expected: string }
  | { readonly type: "bad-path"; readonly path: string }
  | { readonly type: "missing-parent"; readonly path: Path; readonly parent: Path }
  | { readonly type: "duplicate-input-wire"; readonly to: InputRef }
  /** A multi-input's wires must be inputs `first`, `first + 1`, … with none missing; `input` is the first missing. */
  | { readonly type: "multi-input-gap"; readonly node: Path; readonly input: number }
  | { readonly type: "missing-wire-node"; readonly end: "from" | "to"; readonly node: Path };

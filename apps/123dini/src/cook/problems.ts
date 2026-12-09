// What the cook reports, tied to node paths so the editor can mark the node and
// the app can say what went wrong. Plain data.
import type { Path } from "@lovely-nodes/core";
import type { SourceRange } from "../snippet/index.js";

export type CookProblem = {
  readonly path: Path;
  readonly severity: "error" | "warning";
  readonly message: string;
  /** Where in the node's snippet parm, for snippet problems. */
  readonly range?: SourceRange;
};

/** Lines a node printed while cooking (a wrangle's `printf`). */
export type CookLog = {
  readonly path: Path;
  readonly lines: readonly string[];
};

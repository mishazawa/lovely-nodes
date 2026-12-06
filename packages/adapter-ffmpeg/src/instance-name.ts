import type { Path } from "@lovely-nodes/core";

/**
 * The name a node goes by in the filtergraph, as a filter instance (`crop@crop1`) and in
 * its pad labels (`crop1_o0`): its path without the leading `/`, with `.` between the
 * levels of a nested path (`/grade/flips/crop1` → `grade.flips.crop1`). A root node keeps
 * its plain name. Node names never contain `.`, so two paths never share an instance
 * name, and ffmpeg takes `.` in both instance names and labels.
 */
export function instanceName(path: Path): string {
  return path.split("/").filter((segment) => segment !== "").join(".");
}

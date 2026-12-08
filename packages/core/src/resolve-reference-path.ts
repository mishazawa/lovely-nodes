import { ROOT, childPath, parentOf } from "./path.js";
import type { Path } from "./path.js";

/** The parm a reference points at: an absolute node path and a parm name. */
export type ReferenceTarget = { node: Path; parm: string };

/**
 * Where the reference path `path`, written in an expression held by the node at
 * `holder`, points (ADR 0023). An absolute path starts at the root, a relative one
 * at the holder itself, so `tz` is the holder's own parm and `../box1/sizey` a
 * sibling's. The last segment is the parm name, taken as written; before it, `..`
 * climbs one level and `.` or an empty segment stays. Null when the path climbs
 * above the root. Whether the node and parm exist is not checked.
 */
export function resolveReferencePath(holder: Path, path: string): ReferenceTarget | null {
  const segments = path.split("/");
  const parm = segments[segments.length - 1] ?? "";
  let node: Path = path.startsWith("/") ? ROOT : holder;
  for (const segment of segments.slice(0, -1)) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (node === ROOT) return null;
      node = parentOf(node);
    } else {
      node = childPath(node, segment);
    }
  }
  return { node, parm };
}

/** A target written as an absolute parm path: `/net/box1/sizey`; a parm of the root itself is `/q`. */
export function referenceTargetPath(target: ReferenceTarget): string {
  return target.node === ROOT ? `/${target.parm}` : `${target.node}/${target.parm}`;
}

/**
 * The shortest relative reference path from the node `holder` to `target`
 * (ADR 0023): `../` per level up to the common ancestor, then down, then the
 * parm name. The holder's own parm is its bare name (`sizey`), a sibling's
 * `../box1/sizey`. `resolveReferencePath(holder, …)` of the result is `target`.
 */
export function referencePathBetween(holder: Path, target: ReferenceTarget): string {
  const from = segmentsOf(holder);
  const to = segmentsOf(target.node);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  const parts: string[] = [];
  for (let level = common; level < from.length; level++) parts.push("..");
  for (const segment of to.slice(common)) parts.push(segment);
  parts.push(target.parm);
  return parts.join("/");
}

function segmentsOf(path: Path): string[] {
  return path === ROOT ? [] : path.slice(1).split("/");
}

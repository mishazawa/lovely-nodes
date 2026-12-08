import { ROOT, childPath, parentOf, type Path } from "./path.js";
import { mappedPath, type ReferenceMoves } from "./rewrite-references.js";

/**
 * The node a `node` parm's path names (ADR 0029), read from the node at `holder` that
 * holds it. An absolute path starts at the root, a relative one at the holder itself,
 * so `../end1` is a sibling and `.` the holder; `..` climbs one level, `.` and empty
 * segments stay. Null for the empty path (it names no node) and for one that climbs
 * above the root. Whether the node exists is not checked.
 */
export function resolveNodePath(holder: Path, path: string): Path | null {
  if (path === "") return null;
  let node: Path = path.startsWith("/") ? ROOT : holder;
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (node === ROOT) return null;
      node = parentOf(node);
    } else {
      node = childPath(node, segment);
    }
  }
  return node;
}

/**
 * The shortest relative path from the node `holder` to the node `target`: `../` per
 * level up to the common ancestor, then down; `.` for the holder itself.
 * `resolveNodePath(holder, …)` of the result is `target`.
 */
export function nodePathBetween(holder: Path, target: Path): string {
  const from = segmentsOf(holder);
  const to = segmentsOf(target);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  const parts: string[] = [];
  for (let level = common; level < from.length; level++) parts.push("..");
  for (const segment of to.slice(common)) parts.push(segment);
  return parts.length === 0 ? "." : parts.join("/");
}

/**
 * A `node` parm's path rewritten after nodes moved, by the rules of `rewriteReferences`
 * (ADR 0029, 0023): resolved from `holderFrom`, mapped through `moved` and written back
 * from `holderTo`. The text is kept when, read from `holderTo`, it still names the
 * mapped target; otherwise an absolute path is written afresh as absolute, a relative
 * one as the shortest relative path. The empty path and one climbing above the root
 * from `holderFrom` are left as written. For a paste, `moved` maps the copied nodes to
 * their copies, so a path to a copied node follows its copy and one to a node outside
 * keeps its target.
 */
export function rewriteNodePath(path: string, { holderFrom, holderTo, moved }: ReferenceMoves): string {
  const target = resolveNodePath(holderFrom, path);
  if (target === null) return path;
  const newTarget = mappedPath(target, moved);
  if (resolveNodePath(holderTo, path) === newTarget) return path;
  return path.startsWith("/") ? newTarget : nodePathBetween(holderTo, newTarget);
}

function segmentsOf(path: Path): string[] {
  return path === ROOT ? [] : path.slice(1).split("/");
}

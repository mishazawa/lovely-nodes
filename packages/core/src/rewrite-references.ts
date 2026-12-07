import { findReferences } from "./parm-reference.js";
import { ROOT, parentOf, type Path } from "./path.js";
import { resolveReferencePath, type ReferenceTarget } from "./resolve-reference-path.js";

/**
 * What moved, for `rewriteReferences`. `holderFrom` and `holderTo` are where the node
 * holding the expression was and is (the same path when it stayed). `moved` maps old
 * absolute node paths to new ones; a mapped node's descendants move with it, so passing
 * the moved roots is enough. Listing descendants too is allowed: the deepest entry
 * wins, so `rekeySubtree`'s `renames` or a paste's full mapping can be passed as they are.
 * `/` is never looked up: the root does not move.
 */
export type ReferenceMoves = {
  readonly holderFrom: Path;
  readonly holderTo: Path;
  readonly moved: ReadonlyMap<Path, Path>;
};

/**
 * `text` with its parm references rewritten after nodes moved (ADR 0023): each is
 * resolved from `holderFrom`, mapped through `moved`, and written back from `holderTo`
 * in the same style. A reference whose path, read from `holderTo`, still names the
 * mapped target keeps its exact text, non-normalised paths included; any other is
 * written afresh: an absolute path as `/node/parm`, a relative one as the shortest
 * relative path (`../` up to the common ancestor, then down). A reference that climbs
 * above the root from `holderFrom`, escaped `\(ch` and all text outside references are
 * left as written. Only the path inside a form is replaced; its whitespace stays.
 */
export function rewriteReferences(text: string, moves: ReferenceMoves): string {
  let result = "";
  let copiedUpTo = 0;
  for (const reference of findReferences(text)) {
    const path = rewrittenPath(reference.path, moves);
    if (path === reference.path) continue;
    // Only whitespace stands between `(ch` and the path, so its first occurrence is it.
    const pathStart = text.indexOf(reference.path, reference.start + "(ch".length);
    result += text.slice(copiedUpTo, pathStart) + path;
    copiedUpTo = pathStart + reference.path.length;
  }
  return result + text.slice(copiedUpTo);
}

/** The reference path `path` as it should read after the moves. */
function rewrittenPath(path: string, { holderFrom, holderTo, moved }: ReferenceMoves): string {
  const target = resolveReferencePath(holderFrom, path);
  if (target === null) return path;
  const newTarget: ReferenceTarget = { node: mappedPath(target.node, moved), parm: target.parm };
  const asWritten = resolveReferencePath(holderTo, path);
  if (asWritten !== null && asWritten.node === newTarget.node && asWritten.parm === newTarget.parm) return path;
  return path.startsWith("/") ? absoluteReferencePath(newTarget) : relativeReferencePath(holderTo, newTarget);
}

/** Where `path` is after the moves: under its deepest mapped ancestor-or-self, else unchanged. */
function mappedPath(path: Path, moved: ReadonlyMap<Path, Path>): Path {
  let ancestor = path;
  while (ancestor !== ROOT) {
    const to = moved.get(ancestor);
    if (to !== undefined) return to + path.slice(ancestor.length);
    ancestor = parentOf(ancestor);
  }
  return path;
}

function absoluteReferencePath(target: ReferenceTarget): string {
  return target.node === ROOT ? `/${target.parm}` : `${target.node}/${target.parm}`;
}

function segmentsOf(path: Path): string[] {
  return path === ROOT ? [] : path.slice(1).split("/");
}

/** The shortest relative path from `holder` to `target`: `../` per level up, then down. */
function relativeReferencePath(holder: Path, target: ReferenceTarget): string {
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

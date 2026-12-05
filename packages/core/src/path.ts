/** A node's address, e.g. `/video/rotate1`. The root network is `/`. */
export type Path = string;

export const ROOT: Path = "/";

export function childPath(parent: Path, name: string): Path {
  return parent === ROOT ? `/${name}` : `${parent}/${name}`;
}

/** The path of the network a node lives in. */
export function parentOf(path: Path): Path {
  const slash = path.lastIndexOf("/");
  return slash <= 0 ? ROOT : path.slice(0, slash);
}

export function nameOf(path: Path): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * Where `path` ends up when the node at `from` moves to `to`: the node itself and
 * every descendant move; any other path is returned unchanged.
 */
export function movedPath(path: Path, from: Path, to: Path): Path {
  if (path === from) return to;
  if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
  return path;
}

/** Letters, digits and `_`, not starting with a digit. */
export function isValidName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

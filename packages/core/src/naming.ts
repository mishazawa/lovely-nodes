import type { NodeTypeRef } from "./node-type.js";

/** `ffmpeg::hflip::v1` → `hflip`, the stem of auto names like `hflip1`. */
export function baseNameOfType(nodeType: NodeTypeRef): string {
  const parts = nodeType.split("::");
  return parts.length >= 2 ? (parts[parts.length - 2] ?? nodeType) : nodeType;
}

/**
 * The name a new node actually gets among its siblings.
 * An auto name is always numbered (`hflip1`); an explicit name is kept when free
 * and otherwise gets the lowest free numeric suffix.
 */
export function freeName(base: string, taken: ReadonlySet<string>, numbered: boolean): string {
  if (!numbered && !taken.has(base)) return base;
  let n = 1;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

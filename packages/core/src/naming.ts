import type { NodeTypeRef } from "./node-type.js";

/** `ffmpeg::hflip::v1` → `hflip`, the stem of auto names like `hflip1`. */
export function baseNameOfType(nodeType: NodeTypeRef): string {
  const parts = nodeType.split("::");
  return parts.length >= 2 ? (parts[parts.length - 2] ?? nodeType) : nodeType;
}

/**
 * The name a new node actually gets among its siblings.
 * An auto name is always numbered (`hflip1`); an explicit name is kept when free.
 * A taken explicit name has its trailing digits replaced by the lowest free number
 * (`node1` → `node2`), as in Houdini.
 */
export function freeName(base: string, taken: ReadonlySet<string>, numbered: boolean): string {
  if (!numbered && !taken.has(base)) return base;
  const stem = numbered ? base : withoutTrailingDigits(base);
  let n = 1;
  while (taken.has(`${stem}${n}`)) n++;
  return `${stem}${n}`;
}

/** `node12` → `node`, `blur_2` → `blur_`; a name that is all digits is kept whole. */
function withoutTrailingDigits(name: string): string {
  const stem = name.replace(/[0-9]+$/, "");
  return stem === "" ? name : stem;
}

import type { NodeTypeRegistry } from "@lovely-nodes/core";
import type { TabMenuItem } from "./tab-search.js";

/** A submenu row of the Tab menu while nothing is typed (ADR 0039), e.g. `Transform ▸` inside `Video`. */
export type TabMenuSubmenu = {
  readonly kind: "submenu";
  /** Its own level's name, e.g. `Transform`. */
  readonly label: string;
  /** Its full path from the top, e.g. `["Video", "Transform"]`. */
  readonly path: readonly string[];
};

/** A row of one level of the Tab menu's submenus: a submenu, a node type or a node tool. */
export type TabMenuRow = TabMenuSubmenu | TabMenuItem;

/**
 * A `category` split into its levels: `Video/Transform` → `["Video", "Transform"]`,
 * spaces around each level trimmed and empty levels dropped (`/Video//` → `["Video"]`).
 * Left out or blank, the top level: `[]`.
 */
export function categoryPath(category: string | undefined): string[] {
  if (category === undefined) return [];
  const levels: string[] = [];
  for (const part of category.split("/")) {
    const level = part.trim();
    if (level !== "") levels.push(level);
  }
  return levels;
}

/** The submenu path an item is filed under: its type's or tool's `category`. */
export function itemCategory(types: NodeTypeRegistry, item: TabMenuItem): string[] {
  return categoryPath(item.kind === "type" ? types[item.nodeType]?.category : item.tool.category);
}

/**
 * The rows of the submenu at `path` (`[]` for the top level) while nothing is
 * typed: first the submenus one level down, by name, then the items filed right
 * here, in the order given. `items` is what the menu offers (`tabMenuItems` with
 * an empty query, so already filtered by port and sorted by label); a submenu
 * shows only when an item lies somewhere under it, so the port filter empties
 * and hides it. Names compare case-insensitively: `video` and `Video` are one
 * submenu, named as its first item spells it.
 */
export function tabMenuLevel(types: NodeTypeRegistry, items: readonly TabMenuItem[], path: readonly string[]): TabMenuRow[] {
  const submenus = new Map<string, TabMenuSubmenu>();
  const here: TabMenuItem[] = [];
  for (const item of items) {
    const category = itemCategory(types, item);
    if (!startsWithPath(category, path)) continue;
    const next = category[path.length];
    if (next === undefined) {
      here.push(item);
      continue;
    }
    const key = next.toLowerCase();
    if (!submenus.has(key)) submenus.set(key, { kind: "submenu", label: next, path: [...path, next] });
  }
  const sorted = [...submenus.values()].sort((a, b) => compareText(a.label, b.label));
  return [...sorted, ...here];
}

/** Whether `category` lies at or under `path`, levels compared case-insensitively. */
function startsWithPath(category: readonly string[], path: readonly string[]): boolean {
  if (category.length < path.length) return false;
  for (let index = 0; index < path.length; index++) {
    if (category[index]?.toLowerCase() !== path[index]?.toLowerCase()) return false;
  }
  return true;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, "en", { sensitivity: "base" });
}

/** Which side of its parent a submenu panel opens on. */
export type SubmenuSide = "right" | "left";

export type SubmenuPlacementInput = {
  /** The panel it opens from, in the container's pixels. */
  readonly parent: { readonly x: number; readonly y: number; readonly width: number };
  /** The top of the submenu's row, in the container's pixels. */
  readonly rowTop: number;
  /** The new panel's size. */
  readonly width: number;
  readonly height: number;
  /** The container the menu is placed in. */
  readonly bounds: { readonly width: number; readonly height: number };
  /** The side the parent itself opened on (`right` for the top level): deeper panels keep going that way. */
  readonly side: SubmenuSide;
};

/** How far a submenu panel overlaps its parent, so the pointer crosses no gap. */
export const SUBMENU_OVERLAP = 2;

/**
 * Where a submenu panel opens, as Houdini's cascading Tab menu: beside its
 * parent on `side`, its first row level with the submenu's row; on the other
 * side when it would stick out of the container there, and pulled up (never
 * above the top) when it would stick out at the bottom.
 */
export function submenuPlacement(input: SubmenuPlacementInput): { x: number; y: number; side: SubmenuSide } {
  const { parent, width, height, bounds } = input;
  const right = parent.x + parent.width - SUBMENU_OVERLAP;
  const left = parent.x - width + SUBMENU_OVERLAP;
  const fitsRight = right + width <= bounds.width;
  const fitsLeft = left >= 0;
  let side = input.side;
  if (side === "right" && !fitsRight && fitsLeft) side = "left";
  else if (side === "left" && !fitsLeft) side = "right";
  const x = side === "right" ? right : left;
  const y = Math.max(0, Math.min(input.rowTop, bounds.height - height));
  return { x, y, side };
}

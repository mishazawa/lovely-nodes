import type { Overlay } from "./editor-state.js";

/**
 * Whether the widget the network view shows for `shown` (a menu or an
 * in-place editor) can stay open for `wanted`, keeping what its input holds
 * (the search, the highlighted row, uncommitted text). Only the same overlay
 * keeps it; a node's name editor also stays when its node was renamed under
 * it. A node menu re-pointed by a rename is drawn again, since its items name
 * the node.
 */
export function keepsOverlayWidget(shown: Overlay, wanted: Overlay): boolean {
  switch (shown.type) {
    case "tab-menu":
      // A rename of the dragged wire's node keeps the menu: its pick reads the output from the state.
      return wanted.type === "tab-menu" && wanted.at.x === shown.at.x && wanted.at.y === shown.at.y && (wanted.from === undefined) === (shown.from === undefined);
    case "node-menu":
      return wanted.type === "node-menu" && wanted.path === shown.path && wanted.at.x === shown.at.x && wanted.at.y === shown.at.y;
    case "colour-palette":
    case "shape-palette":
      return wanted.type === shown.type && wanted.at.x === shown.at.x && wanted.at.y === shown.at.y;
    case "text-editor": {
      if (wanted.type !== "text-editor") return false;
      const a = shown.target;
      const b = wanted.target;
      if (a.type === "node-name" || b.type === "node-name") return a.type === b.type;
      return a.type === b.type && a.id === b.id;
    }
  }
}

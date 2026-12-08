import type { Fragment } from "./fragment.js";

/**
 * A node tool (ADR 0030): a ready-made piece of network the host offers in the
 * Tab menu beside the node types, such as an adapter's block (begin and end,
 * wired and linked). Picking it pastes `fragment` centred where the menu
 * opened, as `fragment/paste` does: names suffixed where taken, parm references
 * and `node` parm paths following the pasted nodes, one history entry.
 */
export type NodeTool = {
  /** Short name, dimmed beside the label in the menu and searched like a type's short name, e.g. `forloop`. */
  readonly name: string;
  /** What the menu lists, e.g. `For Loop`. */
  readonly label: string;
  /** Shown on hover. */
  readonly description?: string;
  /** Other words the search finds it by, as a node type's `aliases`. */
  readonly aliases?: readonly string[];
  /** The Tab submenu it is filed under while nothing is typed, as a node type's `category`, e.g. `Utility`. */
  readonly category?: string;
  /** What a pick pastes: the clipboard fragment `fragment/paste` takes (e.g. from `parseFragment`). */
  readonly fragment: Fragment;
};

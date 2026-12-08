import { paletteDeclarations } from "./draw-palette.js";

/**
 * The network view's look around the canvas: the path bar, menus, editors and
 * toasts. The canvas drawer's colours and font are CSS custom properties on
 * `.ln-network` (`PALETTE_VARIABLES`), so an app can restyle the view by
 * setting them; the shapes on the canvas are the drawer's.
 */
export const networkViewCss = `
.ln-network {
  --ln-net-bg: #2b2d31; --ln-bar: #25272b; --ln-bar-edge: #41464e;
  ${paletteDeclarations()}
  position: relative; overflow: hidden; background: var(--ln-net-bg); outline: none;
  display: flex; flex-direction: column;
}
.ln-network canvas { display: block; width: 100%; flex: 1 1 auto; min-height: 0; user-select: none; touch-action: none; }
.ln-network.ln-panning canvas, .ln-network.ln-pan-ready canvas { cursor: grab; }
.ln-network.ln-panning canvas { cursor: grabbing; }
.ln-path-bar { display: flex; flex: none; align-items: center; gap: 2px; padding: 4px 10px; background: var(--ln-bar);
  border-bottom: 1px solid var(--ln-bar-edge); font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-path-bar button { padding: 1px 5px; color: var(--ln-name); font: inherit; background: none; border: none; border-radius: 3px;
  cursor: pointer; }
.ln-path-bar button:hover:not(:disabled) { background: #33373d; }
.ln-path-bar button:disabled { color: var(--ln-dim); cursor: default; }
.ln-path-bar .ln-up { margin-right: 8px; border: 1px solid var(--ln-bar-edge); }
.ln-path-bar button.ln-current { color: var(--ln-accent); }
.ln-path-bar .ln-sep { color: var(--ln-dim); }
.ln-item-editor { position: absolute; z-index: 10; box-sizing: border-box; margin: 0; padding: 2px 6px; resize: none;
  font: 12px system-ui, -apple-system, sans-serif; color: #f1f3f5; background: #2a2d32; border: 1px solid var(--ln-accent);
  border-radius: 4px; outline: none; }
.ln-toast { position: absolute; left: 12px; bottom: 12px; z-index: 5; max-width: 70%; padding: 5px 10px; color: var(--ln-name);
  background: #2a2d32; border: 1px solid #41464e; border-radius: 4px; font: 12px system-ui, -apple-system, sans-serif;
  pointer-events: none; }
.ln-toast.ln-problem { border-color: var(--ln-problem); }
.ln-tab-menu, .ln-tab-panel { position: absolute; z-index: 10; box-sizing: border-box; width: 230px; padding: 6px; background: #2a2d32; color: var(--ln-name);
  border: 1px solid #41464e; border-radius: 6px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  font: 13px system-ui, -apple-system, sans-serif; }
.ln-tab-menu input[type="text"] { box-sizing: border-box; width: 100%; margin-bottom: 4px; padding: 3px 7px; font: inherit;
  color: inherit; background: #33373d; border: 1px solid #41464e; border-radius: 4px; outline: none; }
.ln-tab-menu input[type="text"]:focus { border-color: var(--ln-accent); }
.ln-tab-filter { display: flex; align-items: center; gap: 6px; margin: 0 2px 4px; color: var(--ln-dim); font-size: 11px;
  cursor: pointer; user-select: none; }
.ln-tab-filter input { margin: 0; accent-color: var(--ln-accent); }
.ln-tab-list { max-height: 230px; overflow-y: auto; }
.ln-tab-item { display: flex; justify-content: space-between; gap: 8px; padding: 4px 8px; border-radius: 4px; cursor: pointer; }
.ln-tab-item.ln-highlight, .ln-tab-item.ln-open, .ln-tab-item:hover { background: #3a3f47; }
.ln-tab-ref, .ln-tab-none { color: var(--ln-dim); font-size: 11px; }
.ln-tab-icon { flex: none; width: 16px; height: 16px; align-self: center; }
.ln-tab-icon canvas { display: block; width: 16px; height: 16px; }
.ln-tab-icon + span { flex: 1; }
.ln-tab-none { padding: 4px 8px; }
.ln-context-menu { position: absolute; z-index: 10; width: 240px; box-sizing: border-box; padding: 4px; background: #2a2d32;
  color: var(--ln-name); border: 1px solid #41464e; border-radius: 6px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  font: 13px system-ui, -apple-system, sans-serif; outline: none; user-select: none; }
.ln-context-item { display: flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 4px; cursor: pointer; }
.ln-context-item.ln-highlight { background: #3a3f47; }
.ln-context-item.ln-disabled { color: var(--ln-dim); opacity: 0.55; cursor: default; }
.ln-context-check { width: 12px; color: var(--ln-accent); }
.ln-context-label { flex: 1; }
.ln-context-key { color: var(--ln-dim); font-size: 11px; }
.ln-context-separator { height: 1px; margin: 4px 6px; background: #41464e; }
.ln-palette { position: absolute; z-index: 10; box-sizing: border-box; padding: 6px; background: #2a2d32;
  border: 1px solid #41464e; border-radius: 6px; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45); outline: none;
  color: var(--ln-name); font: 12px system-ui, -apple-system, sans-serif; }
.ln-palette-default { padding: 3px 6px; margin-bottom: 6px; border-radius: 4px; cursor: pointer; font-size: 12px; }
.ln-palette-grid { display: grid; gap: 4px; }
.ln-palette-swatch { width: 22px; height: 22px; box-sizing: border-box; border-radius: 4px; border: 1px solid rgba(0, 0, 0, 0.4); cursor: pointer; }
.ln-palette-default.ln-highlight { background: #3a3f47; }
.ln-palette-swatch.ln-highlight { outline: 2px solid var(--ln-accent); outline-offset: 1px; }
.ln-palette [aria-selected="true"].ln-palette-swatch { border: 2px solid #fff; }
.ln-palette-default[aria-selected="true"] { color: var(--ln-accent); }
.ln-shape-palette .ln-palette-swatch { width: 48px; height: 26px; display: flex; align-items: center; justify-content: center;
  border-color: transparent; }
.ln-shape-palette .ln-palette-swatch svg { display: block; fill: var(--ln-node); stroke: var(--ln-node-edge); stroke-width: 1; }
`;

const STYLE_ID = "ln-network-view-styles";

/** Adds the network view's stylesheet to the document once. */
export function installNetworkViewStyles(document: Document): void {
  if (document.getElementById(STYLE_ID) !== null) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = networkViewCss;
  document.head.append(style);
}

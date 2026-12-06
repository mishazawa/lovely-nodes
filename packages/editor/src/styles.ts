/**
 * The network view's look. Colours are CSS custom properties on `.ln-network`,
 * so an app can restyle it without touching the drawer.
 */
export const networkViewCss = `
.ln-network {
  --ln-net-bg: #2b2d31; --ln-node: #4b5059; --ln-node-hover: #5a606a; --ln-node-edge: #1a1c1f;
  --ln-node-bypassed: #5a5630; --ln-flag: #3a3e45; --ln-display: #3f8be0; --ln-bypass: #e3cf43;
  --ln-accent: #f0a640; --ln-problem: #e5605a; --ln-wire: #aab1bb; --ln-port: #c9ced6;
  --ln-name: #f1f3f5; --ln-dim: #8b929c; --ln-subnet: #3f5f66; --ln-subnet-edge: #9cc7cf;
  --ln-subnet-input: #3d5c45; --ln-subnet-output: #66444d; --ln-bar: #25272b; --ln-bar-edge: #41464e;
  position: relative; overflow: hidden; background: var(--ln-net-bg); outline: none;
  display: flex; flex-direction: column;
}
.ln-network svg { display: block; width: 100%; flex: 1 1 auto; min-height: 0; user-select: none; touch-action: none; }
.ln-network.ln-panning svg, .ln-network.ln-pan-ready svg { cursor: grab; }
.ln-network.ln-panning svg { cursor: grabbing; }
.ln-path-bar { display: flex; flex: none; align-items: center; gap: 2px; padding: 4px 10px; background: var(--ln-bar);
  border-bottom: 1px solid var(--ln-bar-edge); font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-path-bar button { padding: 1px 5px; color: var(--ln-name); font: inherit; background: none; border: none; border-radius: 3px;
  cursor: pointer; }
.ln-path-bar button:hover:not(:disabled) { background: #33373d; }
.ln-path-bar button:disabled { color: var(--ln-dim); cursor: default; }
.ln-path-bar .ln-up { margin-right: 8px; border: 1px solid var(--ln-bar-edge); }
.ln-path-bar button.ln-current { color: var(--ln-accent); }
.ln-path-bar .ln-sep { color: var(--ln-dim); }
.ln-wire { fill: none; stroke: var(--ln-wire); stroke-width: 2; }
.ln-wire.ln-selected { stroke: var(--ln-accent); stroke-width: 3; }
.ln-wire.ln-problem { stroke: var(--ln-problem); }
.ln-wire.ln-insert { stroke: var(--ln-accent); stroke-width: 5; }
.ln-wire.ln-insert.ln-insert-mismatch { stroke: var(--ln-problem); }
.ln-wire.ln-draft { stroke-dasharray: 5 4; pointer-events: none; }
.ln-wire.ln-cut { stroke: var(--ln-problem); stroke-dasharray: 6 4; }
.ln-wire.ln-planned { stroke: var(--ln-accent); stroke-dasharray: 6 4; pointer-events: none; }
.ln-wire-stroke { fill: none; stroke: var(--ln-accent); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round;
  vector-effect: non-scaling-stroke; pointer-events: none; }
.ln-knife { fill: none; stroke: var(--ln-problem); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round;
  vector-effect: non-scaling-stroke; pointer-events: none; }
.ln-node .ln-body { fill: var(--ln-node); stroke: var(--ln-node-edge); stroke-width: 1; }
.ln-node:hover .ln-body { fill: var(--ln-node-hover); }
.ln-node.ln-subnet .ln-body { fill: var(--ln-subnet); stroke: var(--ln-subnet-edge); stroke-width: 1.5; }
.ln-node.ln-subnet-input .ln-body { fill: var(--ln-subnet-input); }
.ln-node.ln-subnet-output .ln-body { fill: var(--ln-subnet-output); }
.ln-node.ln-bypassed .ln-body { fill: var(--ln-node-bypassed); }
.ln-node.ln-problem .ln-body { stroke: var(--ln-problem); stroke-width: 2; }
.ln-node.ln-selected .ln-body { stroke: var(--ln-accent); stroke-width: 2; }
.ln-node.ln-current .ln-body { stroke-width: 3.5; }
.ln-node.ln-visited .ln-body { fill: #5b4a2c; stroke: var(--ln-accent); stroke-width: 2; }
.ln-select-box { fill: rgba(240, 166, 64, 0.08); stroke: var(--ln-accent); stroke-width: 1; stroke-dasharray: 4 3;
  vector-effect: non-scaling-stroke; pointer-events: none; }
.ln-flag { fill: var(--ln-flag); stroke: var(--ln-node-edge); }
.ln-flag:hover { fill: #6a707a; }
.ln-flag.ln-bypass.ln-on { fill: var(--ln-bypass); }
.ln-flag.ln-display.ln-on { fill: var(--ln-display); }
.ln-name { fill: var(--ln-name); font: 600 12px system-ui, -apple-system, sans-serif; pointer-events: none; }
.ln-type { fill: var(--ln-dim); font: 11px system-ui, -apple-system, sans-serif; pointer-events: none; }
.ln-warn { fill: var(--ln-problem); font: 700 12px system-ui, -apple-system, sans-serif; pointer-events: none; }
.ln-port { fill: var(--ln-port); stroke: var(--ln-node-edge); }
.ln-port.ln-problem { fill: var(--ln-problem); }
.ln-port.ln-dimmed { fill: #555a62; }
.ln-port-number { fill: var(--ln-dim); font: 9px system-ui, -apple-system, sans-serif; pointer-events: none; }
.ln-port-number.ln-dimmed { opacity: 0.6; }
.ln-caption { fill: #b9bec6; }
.ln-port:hover { fill: var(--ln-accent); }
.ln-multi { fill: var(--ln-flag); stroke: var(--ln-port); stroke-width: 1; }
.ln-multi.ln-problem { stroke: var(--ln-problem); }
.ln-multi:hover { stroke: var(--ln-accent); }
.ln-multi-slot { fill: none; stroke: var(--ln-dim); stroke-dasharray: 2 2; pointer-events: none; }
.ln-netbox-frame { fill-opacity: 0.18; stroke: none; }
.ln-netbox-title { fill-opacity: 0.85; stroke: none; }
.ln-netbox.ln-selected .ln-netbox-frame, .ln-netbox.ln-selected .ln-netbox-title { stroke: var(--ln-accent); stroke-width: 2; }
.ln-netbox-label { fill: var(--ln-name); font: 600 12px system-ui, -apple-system, sans-serif; pointer-events: none; }
.ln-note-body { stroke: rgba(0, 0, 0, 0.35); stroke-width: 1; }
.ln-note.ln-selected .ln-note-body { stroke: var(--ln-accent); stroke-width: 2; }
.ln-note-text { pointer-events: none; overflow: hidden; }
.ln-note-line { fill: #22252a; font: 12px system-ui, -apple-system, sans-serif; white-space: pre; }
.ln-collapse-hit { fill: transparent; }
.ln-collapse-mark { fill: rgba(0, 0, 0, 0.55); pointer-events: none; }
.ln-netbox .ln-collapse-mark { fill: var(--ln-name); }
.ln-collapse:hover .ln-collapse-mark { fill: var(--ln-accent); }
.ln-swatch { stroke: rgba(255, 255, 255, 0.7); stroke-width: 1; }
.ln-swatch:hover { stroke: var(--ln-accent); stroke-width: 2; }
.ln-resize { fill: rgba(0, 0, 0, 0.25); }
.ln-resize:hover { fill: var(--ln-accent); }
.ln-item-editor { position: absolute; z-index: 10; box-sizing: border-box; margin: 0; padding: 2px 6px; resize: none;
  font: 12px system-ui, -apple-system, sans-serif; color: #f1f3f5; background: #2a2d32; border: 1px solid var(--ln-accent);
  border-radius: 4px; outline: none; }
.ln-toast { position: absolute; left: 12px; bottom: 12px; z-index: 5; max-width: 70%; padding: 5px 10px; color: var(--ln-name);
  background: #2a2d32; border: 1px solid #41464e; border-radius: 4px; font: 12px system-ui, -apple-system, sans-serif;
  pointer-events: none; }
.ln-toast.ln-problem { border-color: var(--ln-problem); }
.ln-tab-menu { position: absolute; z-index: 10; width: 230px; padding: 6px; background: #2a2d32; color: var(--ln-name);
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
.ln-tab-item.ln-highlight, .ln-tab-item:hover { background: #3a3f47; }
.ln-tab-ref, .ln-tab-none { color: var(--ln-dim); font-size: 11px; }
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

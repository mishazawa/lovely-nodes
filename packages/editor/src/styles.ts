/**
 * The network view's look. Colours are CSS custom properties on `.ln-network`,
 * so an app can restyle it without touching the drawer.
 */
export const networkViewCss = `
.ln-network {
  --ln-net-bg: #2b2d31; --ln-node: #4b5059; --ln-node-hover: #5a606a; --ln-node-edge: #1a1c1f;
  --ln-node-bypassed: #5a5630; --ln-flag: #3a3e45; --ln-display: #3f8be0; --ln-bypass: #e3cf43;
  --ln-accent: #f0a640; --ln-problem: #e5605a; --ln-wire: #aab1bb; --ln-port: #c9ced6;
  --ln-name: #f1f3f5; --ln-dim: #8b929c;
  position: relative; overflow: hidden; background: var(--ln-net-bg); outline: none;
}
.ln-network svg { display: block; width: 100%; height: 100%; user-select: none; touch-action: none; }
.ln-network.ln-panning svg, .ln-network.ln-pan-ready svg { cursor: grab; }
.ln-network.ln-panning svg { cursor: grabbing; }
.ln-network .ln-path { position: absolute; top: 8px; left: 12px; color: var(--ln-dim); pointer-events: none;
  font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-wire { fill: none; stroke: var(--ln-wire); stroke-width: 2; }
.ln-wire.ln-selected { stroke: var(--ln-accent); stroke-width: 3; }
.ln-wire.ln-problem { stroke: var(--ln-problem); }
.ln-wire.ln-draft { stroke-dasharray: 5 4; pointer-events: none; }
.ln-node .ln-body { fill: var(--ln-node); stroke: var(--ln-node-edge); stroke-width: 1; }
.ln-node:hover .ln-body { fill: var(--ln-node-hover); }
.ln-node.ln-bypassed .ln-body { fill: var(--ln-node-bypassed); }
.ln-node.ln-problem .ln-body { stroke: var(--ln-problem); stroke-width: 2; }
.ln-node.ln-selected .ln-body { stroke: var(--ln-accent); stroke-width: 2; }
.ln-node.ln-current .ln-body { stroke-width: 3.5; }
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
.ln-port:hover { fill: var(--ln-accent); }
.ln-multi { fill: var(--ln-flag); stroke: var(--ln-port); stroke-width: 1; }
.ln-multi.ln-problem { stroke: var(--ln-problem); }
.ln-multi:hover { stroke: var(--ln-accent); }
.ln-multi-slot { fill: none; stroke: var(--ln-dim); stroke-dasharray: 2 2; pointer-events: none; }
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

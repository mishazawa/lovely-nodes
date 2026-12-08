/**
 * The Parameter panel's look. Colours are CSS custom properties on
 * `.ln-parm-panel`, so an app can restyle it.
 */
export const parmPanelCss = `
.ln-parm-panel {
  --ln-panel-text: #d8dbe0; --ln-panel-dim: #8b929c; --ln-panel-field: #33373d; --ln-panel-line: #41464e;
  --ln-panel-accent: #f0a640; --ln-panel-problem: #e5605a; --ln-panel-warning: #e8c33c; --ln-panel-display: #3f8be0; --ln-panel-bypass: #e3cf43;
  --ln-panel-template: #c77dbf; --ln-panel-lock: #b5654a;
  --ln-panel-expression: #7fc6a4; --ln-panel-label-max: 160px;
  color: var(--ln-panel-text); font: 13px/1.4 system-ui, -apple-system, sans-serif;
}
.ln-parm-panel .ln-panel-title { margin: 0 0 2px; font-size: 14px; font-weight: 600; }
.ln-parm-panel .ln-panel-type { margin: 0 0 10px; color: var(--ln-panel-dim); font: 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-parm-panel .ln-panel-type-label { font: 600 12px system-ui, -apple-system, sans-serif; color: var(--ln-panel-text); }
.ln-parm-panel .ln-panel-description { margin: -4px 0 10px; color: var(--ln-panel-dim); font-size: 12px; }
.ln-parm-panel td.ln-parm-label.ln-has-help { cursor: help; text-decoration: underline dotted; text-underline-offset: 3px; }
.ln-parm-panel .ln-panel-empty { color: var(--ln-panel-dim); }
.ln-parm-panel .ln-panel-more { margin: -6px 0 10px; color: var(--ln-panel-dim); font-size: 11px; }
.ln-parm-panel table { width: 100%; border-collapse: collapse; }
.ln-parm-panel td { padding: 3px 0; vertical-align: middle; }
.ln-parm-panel td.ln-parm-label { width: 90px; padding-right: 10px; color: var(--ln-panel-dim); text-align: right; white-space: nowrap; }
.ln-parm-panel .ln-parm-label-text { display: block; max-width: var(--ln-panel-label-max, 160px); margin-left: auto; overflow: hidden; text-overflow: ellipsis; }
.ln-parm-panel tr.ln-section td { padding-top: 10px; }
.ln-parm-panel input, .ln-parm-panel select, .ln-parm-panel button, .ln-parm-panel textarea {
  box-sizing: border-box; font: inherit; color: inherit; background: var(--ln-panel-field);
  border: 1px solid var(--ln-panel-line); border-radius: 4px; padding: 2px 6px; }
.ln-parm-panel input[type="text"] { width: 100%; }
.ln-parm-panel input[type="number"] { width: 90px; }
.ln-parm-panel textarea.ln-multiline-field {
  display: block; width: 100%; min-height: 3em; padding: 4px 6px; resize: vertical; tab-size: 4;
  font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-parm-panel tr.ln-multiline td.ln-parm-label { vertical-align: top; padding-top: 7px; }
.ln-parm-panel tr.ln-multiline.ln-section td.ln-parm-label { padding-top: 14px; }
.ln-parm-panel .ln-slider-field { display: flex; align-items: center; gap: 8px; }
.ln-parm-panel input[type="range"].ln-slider {
  flex: 1; min-width: 60px; margin: 0; padding: 0; border: none; background: transparent; accent-color: var(--ln-panel-accent); }
.ln-parm-panel input:focus, .ln-parm-panel select:focus, .ln-parm-panel textarea:focus { outline: none; border-color: var(--ln-panel-accent); }
.ln-parm-panel input.ln-name-field { font-weight: 600; }
.ln-parm-panel button { cursor: pointer; margin-right: 4px; }
.ln-parm-panel button.ln-on.ln-display { background: var(--ln-panel-display); border-color: var(--ln-panel-display); color: #fff; }
.ln-parm-panel button.ln-on.ln-bypass { background: var(--ln-panel-bypass); border-color: var(--ln-panel-bypass); color: #222; }
.ln-parm-panel button.ln-on.ln-template { background: var(--ln-panel-template); border-color: var(--ln-panel-template); color: #fff; }
.ln-parm-panel button.ln-on.ln-lock { background: var(--ln-panel-lock); border-color: var(--ln-panel-lock); color: #fff; }
.ln-parm-panel .ln-unwired { color: var(--ln-panel-dim); }
.ln-parm-panel button.ln-reorder { margin: 0 0 0 4px; padding: 0 5px; font-size: 10px; }
.ln-parm-panel button.ln-reorder:disabled { opacity: 0.35; cursor: default; }
.ln-parm-panel input:disabled, .ln-parm-panel textarea:disabled { color: var(--ln-panel-dim); background: transparent; cursor: default; }
.ln-parm-panel button.ln-extract { margin-top: 12px; }
.ln-parm-panel .ln-panel-problems { margin-top: 10px; }
.ln-parm-panel .ln-panel-problem { color: var(--ln-panel-problem); white-space: pre-wrap; overflow-wrap: anywhere; }
.ln-parm-panel .ln-panel-problem.ln-panel-warning { color: var(--ln-panel-warning); }
.ln-parm-panel tr.ln-parm-error td.ln-parm-label { color: var(--ln-panel-problem); }
.ln-parm-panel tr.ln-parm-warning td.ln-parm-label { color: var(--ln-panel-warning); }
.ln-parm-panel input.ln-ladder-active { border-color: var(--ln-panel-accent); }
.ln-parm-panel .ln-field-error { border-color: var(--ln-panel-problem); }
.ln-parm-panel .ln-tuple { display: flex; gap: 4px; }
.ln-parm-panel .ln-tuple input.ln-tuple-component { flex: 1; min-width: 0; width: 0; }
.ln-parm-panel .ln-tuple input.ln-swatch { flex: none; width: 28px; height: 20px; padding: 0; border: 1px solid var(--ln-panel-line); border-radius: 3px; background: none; cursor: pointer; }
.ln-parm-panel input.ln-tuple-component.ln-expression { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-parm-panel button.ln-multi-button { flex: none; margin-left: 4px; padding: 2px 6px; line-height: 1.2; }
.ln-parm-panel tr.ln-multi-count td:last-child { display: flex; align-items: center; }
.ln-parm-panel tr.ln-multi-count .ln-slider-field { flex: 1; }
.ln-parm-panel tr.ln-parm-disabled td.ln-parm-label, .ln-parm-panel tr.ln-tuple-disabled td.ln-parm-label { opacity: 0.5; }
.ln-parm-panel .ln-ramp-wrapper { padding: 0 6px; }
.ln-parm-panel svg.ln-ramp { display: block; width: 100%; overflow: visible; background: var(--ln-panel-field); border-radius: 3px; cursor: crosshair; outline: none; }
.ln-parm-panel svg.ln-ramp:focus { box-shadow: 0 0 0 1px var(--ln-panel-accent); }
.ln-parm-panel svg.ln-ramp.ln-ramp-disabled { opacity: 0.5; cursor: default; }
.ln-parm-panel .ln-ramp-curve { fill: none; stroke: var(--ln-panel-text); stroke-width: 1.5px; }
.ln-parm-panel .ln-ramp-key { fill: var(--ln-panel-text); stroke: #222; stroke-width: 1px; cursor: grab; }
.ln-parm-panel .ln-ramp-key.ln-ramp-key-selected { stroke: var(--ln-panel-accent); stroke-width: 2px; }
.ln-parm-panel tr.ln-ramp-key-head td:last-child { display: flex; align-items: center; gap: 4px; }
.ln-parm-panel tr.ln-tabs-row td { padding-top: 8px; }
.ln-parm-panel .ln-tabs { display: flex; flex-wrap: wrap; gap: 2px; border-bottom: 1px solid var(--ln-panel-line); }
.ln-parm-panel button.ln-tab { margin: 0; border-radius: 4px 4px 0 0; border-bottom: none; color: var(--ln-panel-dim); }
.ln-parm-panel button.ln-tab.ln-tab-open { color: var(--ln-panel-text); background: var(--ln-panel-line); }
.ln-parm-panel tr.ln-folder-head td { padding-top: 6px; }
.ln-parm-panel button.ln-folder-toggle { border: none; background: none; padding: 2px 0; font-weight: 600; color: var(--ln-panel-text); cursor: pointer; }
.ln-parm-panel .ln-folder-title { display: block; font-weight: 600; border-bottom: 1px solid var(--ln-panel-line); }
.ln-parm-panel .ln-folder-error { color: var(--ln-panel-problem) !important; }
.ln-parm-panel .ln-folder-warning { color: var(--ln-panel-warning) !important; }
.ln-parm-panel tr.ln-in-folder > td:first-child { border-left: 2px solid var(--ln-panel-line); padding-left: calc(var(--ln-depth, 1) * 8px); }
.ln-parm-panel tr.ln-instance-head td { padding-top: 6px; border-top: 1px dashed var(--ln-panel-line); }
.ln-parm-panel .ln-instance-number { color: var(--ln-panel-dim); font-weight: 600; margin-right: 4px; }
.ln-parm-panel .ln-field-warning { border-color: var(--ln-panel-warning); }
.ln-parm-panel .ln-expression-field { display: flex; align-items: center; gap: 6px; }
.ln-parm-panel .ln-expression-mark {
  padding: 0 4px; border-radius: 3px; background: var(--ln-panel-expression); color: #222;
  font: 600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-parm-panel input.ln-expression, .ln-parm-panel select.ln-expression, .ln-parm-panel .ln-expression-text {
  flex: 1; min-width: 0; color: var(--ln-panel-expression); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ln-parm-panel .ln-menu-field { display: flex; align-items: flex-start; gap: 4px; }
.ln-parm-panel .ln-menu-field > :first-child { flex: 1; min-width: 0; }
.ln-parm-panel button.ln-parm-menu-button { flex: none; padding: 2px 6px; line-height: 1.2; }
.ln-parm-menu {
  --ln-menu-bg: #2a2d32; --ln-menu-text: #d8dbe0; --ln-menu-dim: #8b929c; --ln-menu-line: #41464e; --ln-menu-accent: #f0a640;
  position: fixed; z-index: 1000; box-sizing: border-box; min-width: 140px; max-height: 280px; overflow-y: auto;
  padding: 3px 0; background: var(--ln-menu-bg); border: 1px solid var(--ln-menu-line); border-radius: 4px;
  color: var(--ln-menu-text); font: 13px/1.4 system-ui, -apple-system, sans-serif; box-shadow: 0 4px 14px #0008; outline: none; }
.ln-parm-menu .ln-parm-menu-item { display: flex; gap: 6px; padding: 2px 10px 2px 6px; cursor: default; white-space: nowrap; }
.ln-parm-menu .ln-parm-menu-check { width: 12px; flex: none; color: var(--ln-menu-accent); }
.ln-parm-menu .ln-parm-menu-item.ln-highlight { background: var(--ln-menu-accent); color: #222; }
.ln-parm-menu .ln-parm-menu-item.ln-highlight .ln-parm-menu-check { color: #222; }
.ln-parm-menu .ln-parm-menu-item.ln-disabled { color: var(--ln-menu-dim); font-style: italic; }
.ln-parm-menu.ln-node-picker { min-width: 200px; max-height: 320px; padding-top: 0; }
.ln-parm-menu.ln-node-picker input.ln-node-picker-search { position: sticky; top: 0; box-sizing: border-box; width: 100%; margin: 0 0 3px;
  padding: 4px 8px; border: none; border-bottom: 1px solid var(--ln-menu-line); background: var(--ln-menu-bg); color: var(--ln-menu-text); font: inherit; outline: none; }
.ln-parm-menu.ln-node-picker .ln-parm-menu-item.ln-current { font-weight: 600; }
.ln-parm-menu.ln-node-picker .ln-parm-menu-item.ln-disabled { font-style: normal; }
.ln-parm-menu.ln-parm-context-menu .ln-parm-menu-item { padding: 2px 12px; }
.ln-parm-menu.ln-parm-context-menu .ln-parm-menu-item.ln-disabled { font-style: normal; }
.ln-parm-ladder {
  --ln-ladder-bg: #2a2d32ee; --ln-ladder-text: #d8dbe0; --ln-ladder-line: #41464e; --ln-ladder-accent: #f0a640;
  position: fixed; z-index: 1000; box-sizing: border-box; pointer-events: none; user-select: none;
  background: var(--ln-ladder-bg); border: 1px solid var(--ln-ladder-line); border-radius: 4px;
  color: var(--ln-ladder-text); font: 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  box-shadow: 0 4px 14px #0008; }
.ln-parm-ladder .ln-ladder-rung {
  box-sizing: border-box; display: flex; align-items: center; justify-content: center;
  border-bottom: 1px solid var(--ln-ladder-line); }
.ln-parm-ladder .ln-ladder-rung:last-of-type { border-bottom: none; }
.ln-parm-ladder .ln-ladder-rung.ln-selected { background: var(--ln-ladder-accent); color: #222; font-weight: 600; }
.ln-parm-ladder .ln-ladder-value {
  position: absolute; left: 100%; margin-left: 6px; padding: 0 6px; display: flex; align-items: center;
  white-space: nowrap; background: var(--ln-ladder-bg); border: 1px solid var(--ln-ladder-accent); border-radius: 4px; box-sizing: border-box; }
`;

const STYLE_ID = "ln-parm-panel-styles";

/** Adds the Parameter panel's stylesheet to the document once. */
export function installParmPanelStyles(document: Document): void {
  if (document.getElementById(STYLE_ID) !== null) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = parmPanelCss;
  document.head.append(style);
}

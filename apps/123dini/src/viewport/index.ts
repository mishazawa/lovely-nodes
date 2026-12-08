// Public API of the viewport layer: WebGL2 drawing of a geometry (twgl.js),
// our own camera, orbit control and picking (gl-matrix).
// May import: geometry. DOM and WebGL live here. See docs/ARCHITECTURE.md.
export { geometryBounds } from "./bounds.js";
export type { Bounds } from "./bounds.js";
export { DEFAULT_CAMERA, dolly, frameBounds, pan, tumble } from "./camera.js";
export type { Camera } from "./camera.js";
export { meshBuffers } from "./meshBuffers.js";
export type { MeshBuffers } from "./meshBuffers.js";
export { templateLines } from "./templateLines.js";
export { mountViewport } from "./mountViewport.js";
export type { ComponentSelection, SelectionCommand, SelectorStart, Viewport, ViewportOptions } from "./mountViewport.js";
export type { ComponentType } from "./picking.js";
export { DEFAULT_DISPLAY_OPTIONS, loadDisplayOptions, nextShading, parseDisplayOptions, saveDisplayOptions } from "./displayOptions.js";
export type { DisplayOptions, OptionStorage, Shading } from "./displayOptions.js";

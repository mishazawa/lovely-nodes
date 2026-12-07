# 0021: Draw the network view on a canvas

Status: accepted 2026-12-07; built in [#204](https://github.com/mishazawa/lovely-nodes/issues/204). Supersedes the SVG choice of [ADR 0007](0007-svg-network-view-behind-a-scene.md) for the drawer; its split into a pure scene and a thin drawer stays.

## Context

The network view drew the scene as SVG. On a large network fully in view the time went to the browser, not to our code: measured on `develop` at `755d8df` with 915 nodes in view, about 11 000 SVG elements, 2 ms of our code per pan step and 7 ms per zoom step, but about 32 ms per frame while panning (30 fps). The scene and the drag steps were already linear ([#199](https://github.com/mishazawa/lovely-nodes/issues/199)) and the SVG drawer already redrew only what changed and culled what was off screen ([#200](https://github.com/mishazawa/lovely-nodes/issues/200)); neither helps when everything is in view, because the browser lays out and paints every element. ADR 0007 foresaw this: moving to Canvas2D replaces only the drawer.

## Decision

- **One Canvas2D drawer** (`draw-canvas.ts`, `createSceneDrawer(canvas)`) draws the same scene: nodes (body, flags, ports, port numbers, multi-input bar, the name and side note beside the box, the problem mark), dots, wires, network boxes, sticky notes, the selection box and the drag marks. **The SVG drawer is removed**, not kept as an option: two drawers would have to change together with every change to how a node looks.
- **Every draw repaints the canvas**, layer by layer (boxes and notes, wires, bodies, flags, bars, ports, text, drag marks), batching items that share a look into one path. Nodes whose drawings overlap split the node layers into runs (`drawRuns`), drawn in scene order, so a node lies whole over the ones before it as it did in SVG; with no overlap the whole network is one run. The scene lists selected nodes after the others and the current node last, so the node being worked on is on top for drawing and hit-testing alike. Only the items in view (`visibleItems`, `CULL_MARGIN`) are drawn. Below `MIN_TEXT_SCALE` (text under about 4 screen pixels) text is left out.
- **The view redraws at most once per animation frame**: a notification computes the scene at once (overlays and hit-testing read it) and requests a frame that paints it.
- **What SVG and CSS gave for free is written by hand**, as pure functions with tests where they decide something: the looks of bodies and wires and where text goes (`draw-look.ts`); the hover highlight from the view's own hover state, the topmost hit region under the pointer (`view-hover.ts`); tooltips of flags, ports, bars and the problem mark as the canvas's `title` (`tooltipAt`); sharp output with `devicePixelRatio` and on element resize (`canvas-size.ts`).
- **Colours and the font stay themable**: they are CSS custom properties on `.ln-network` (`PALETTE_VARIABLES`), read into the drawer before each frame (`readPalette`). The shape of a node can no longer be changed from CSS.
- **Unchanged**: `scene()`, the hit regions, the gesture steps, the editor store and the public API. The Tab menu, the node menu, the in-place text editors, toasts and the path bar stay HTML over the view.

## Consequences

- Panning and zooming a 915-node network fully in view cost about 3 ms of dispatch and 3 ms of drawing per step, well inside a 60 Hz frame.
- Selectors such as `.ln-body`, `.ln-wire` or `.ln-port` no longer exist; nothing on the canvas can be inspected in devtools or styled per element.
- A name beside a node is not part of its overlap test, so it can be drawn under a node that a later run puts over it.
- No picture tests: the tests have no canvas. The drawer stays thin and its decisions are tested as pure functions.
- WebGL and instanced drawing remain a later swap of the drawer alone.

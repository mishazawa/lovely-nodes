# 0007: SVG network view behind a pure scene

Status: the SVG drawer is superseded by [ADR 0021](0021-canvas-network-view.md) (Canvas2D); the split into a pure scene and a thin drawer stands.

## Context
The original brief said "Canvas2D now, WebGL if node counts demand it". The stage 1 prototype used SVG and handled the playground's graphs easily. Canvas2D needs hand-written hit-testing, text layout, HiDPI handling and selection; SVG gets them from the browser but slows down somewhere around a thousand elements while dragging or zooming.

## Decision
Draw the network view with SVG, but split it in two: a pure function computes the scene (node boxes, wire curves, hit regions, view transform) from the graph, layout, view and selection, and a thin drawer turns the scene into SVG.

## Consequences
- Stage 1 stays small and debuggable in devtools; styling is CSS.
- Pan and zoom are one transform on the scene.
- Moving to Canvas2D or WebGL for large networks replaces only the drawer; scene logic and its tests stay.

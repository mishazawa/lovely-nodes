# 0034: Node shapes, picked per node, with a type's default

Status: accepted 2026-12-08.

## Context

Houdini users mark nodes up by shape as well as colour (Shift+Z): an outline for a network's output, a switch, a reference. Every node here was the same rounded rectangle. Shape is cosmetic like colour, so it belongs with the node's colour in the editor's appearance data (ADR 0033), which was named for the node's whole look so a shape could join it. Issue #279.

## Decision

Settled with the developer:

- **A small fixed set of our own shapes**, `NodeShape` in core: `rectangle` (the default), `pill`, `hexagon`, `funnel-down` and `arrow-down`. Houdini has about thirty; five cover the usual marks (an end, a branch, an output) and keep the palette one row. A host cannot add shapes; more can be added to the list later without breaking saved scenes.
- **Inside the box**: every shape is drawn in the node's 150 × 30 box and keeps the middle of its top and bottom edges, so ports, wires, hit regions, flags' hit areas and layout are those of a rectangle. The flag strips are drawn cut to the outline. A dot stays a circle: the shape palette is refused for dots alone, `selection/shape` skips them, and the node menu has no Shape… on a dot.
- **A node's own shape is editor data**, the field `shape` of `NodeAppearance` (ADR 0033): it follows renames and deletes, is saved in the scene file and changes in one history entry, all exactly as the colour. The editor section stays version 4, which is not released yet; `appearance` entries gain `"shape": "hexagon"` after `colour`. An unknown shape in a file is dropped (the colour of the entry stays).
- **A type's default**: `NodeType.shape?: NodeShape`, display data like `colour`. A node shows its own shape, else its type's, else `rectangle` (`nodeOutline`, `SceneNode.outline`).
- **Picking**: keymap action `shape` (Shift+Z, as in Houdini) and Shape… in the node menu open the overlay `shape-palette { at }` (`overlay/shape-palette`); a pick is `selection/shape { shape | null }`, which closes the palette in the same step. The palette is the colour palette's, made generic (`openSwatchPalette`): a Default row (back to the type's shape) over a row of previews drawn from the same outlines as the canvas.
- **Drawing**: `shapeOutline(shape, box)` (pure) gives a rounded rectangle (rectangle, pill) or a convex polygon (hexagon, funnel, arrow) whose corners the drawer rounds a little. The body's fill and edge (selection, problems, hover) follow the outline.

## Decisions taken

Choices the issue left open that were made without the developer (the set of five shapes was the developer's), to revisit if wanted:

- Shift+Z and Shape… in the node menu, with the same palette as the colours (Default row, then one row of previews).
- Dots keep their circle: `selection/shape` skips them, and the palette and menu item are not offered for dots alone.
- The flag strips are cut to the outline, but their hit areas stay rectangles.
- The editor section stays version 4, which is still unreleased.
- The playground gives the ffmpeg output node the `funnel-down` shape by default.

## Consequences

- Copy, paste and duplicate do not carry shapes yet, as for colours (ADR 0033).
- A shape cannot make a node bigger or move its ports; a shape that needs that (a wide output, a tall switch) would need a decision about layout and hit-testing first.
- A host that wants its own outlines has no hook; adding one would mean a drawing callback beside `nodeIcon`.

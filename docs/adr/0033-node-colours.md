# 0033: Node colours, picked per node, with a type's default

Status: accepted 2026-12-08.

## Context

Nodes had no colour, so a network could not be marked up the way Houdini users do (the colour palette under C), and the block area waited for one ("when nodes get colours, the end's will replace `--ln-block`", ADR 0030). Houdini also lets an asset carry a default colour (Set Default Color, HDA defaults). Colour is cosmetic: `ARCHITECTURE.md` has always kept "position, color, shape and other cosmetics" out of core and in the editor's own data, keyed by path (ADR 0003, ADR 0015). Issue #278.

## Decision

Settled with the developer:

- **A node's own colour is editor data**, `EditorState.appearance`: `Record<Path, NodeAppearance>`, `NodeAppearance = { colour?: string }` (a CSS colour). It is named for the node's whole look so the shape of #279 joins it as another field. It follows `node:renamed` (re-keys, a subtree too) and `node:deleted` (drops the entry, so a new node taking the path later starts plain). Undo of a delete puts it back because the delete's history entry records the dropped entries.
- **One history entry per change**: an entry holds the appearances it touched by path (`appearance: { before, after }`, null for "none"), computed from the same comparison of states that makes the editor events, which gain `appearance:changed { paths }`. A foreign rename moves the paths in the history as for positions.
- **Saved in the scene file**: the editor section goes to version 4 with `appearance: { "/path": { "colour": "#35587f" } }`, keys sorted, nodes without an own colour absent; versions 1–3 migrate to no colours. `EditorData.appearance` is optional for hosts that build editor data by hand.
- **A type's default**: `NodeType.colour?: string`, display data like `label` (never saved in graphs). A node shows its own colour, else its type's, else the theme's `--ln-node`.
- **Picking**: Houdini's C, keymap action `colour` (C), and Colour… in the node menu open the palette, the overlay `colour-palette { at }` (`overlay/colour-palette`, refused with no node selected). It is a Default row (back to the type's colour) over a grid of swatches; a pick is the intent `selection/colour { colour | null }`, which colours every selected node (dots too) in one entry and closes the palette in the same step. Arrows and Enter pick, Escape or a press elsewhere closes.
- **The palette**: twelve muted colours of our own that keep the white names and flag strips readable on the dark network (`NODE_COLOURS`); a host replaces the list with the option `nodeColours` of `mountNetworkView` and `mountEditor`. The file stores the colour itself, so changing the palette never changes saved scenes.
- **Drawing**: `SceneNode.colour` is the colour the body is filled with (`nodeColour`); `bodyLook` gives it as `tint`, which replaces the role's fill, is lightened under the pointer, and gives way to the bypass and wire-stroke fills; edges (selection, problems) are drawn as before. A block area takes its end's colour, translucent (`SceneBlock.colour`), else `--ln-block`.

## Decisions taken

Choices the issue left open that were made without the developer, to revisit if wanted:

- A delete drops the node's colour (positions are kept instead), so a new node at the same path starts plain; undo still restores it through the history entry.
- A block area is tinted with its end node's colour.
- Dots can be coloured.
- The data is named `appearance` (not `colours`), so later cosmetics such as the shape join it as fields.

## Consequences

- Copy, paste and duplicate do not carry colours yet (the clipboard fragment holds positions only); a follow-up can add them to the fragment.
- A scene file with colours does not load its editor section in an older version (`newer-version`), which opens the graph laid out afresh, as for any newer section.
- Colouring by a rule (type category, cook time) is not part of this; a host could build it on `appearance` later.

# 0013. Groups on every node, and selecting in the viewport

Status: accepted, 2026-12-08. Issue #25.

## Context

Stage 2 makes faces pickable, groupable and deletable. That needs one group pattern syntax for every node, nodes that make and use groups, and a way from a viewport pick to the graph. The snippet layer already had the pattern syntax (`expandpointgroup`), but operations other than the wrangle could not reach it without the snippet layer.

## Decision

- **Group patterns live in the geometry layer** (`patternMask`, `numbersPattern`, `globMatch`; `src/geometry/groupPattern.ts`), moved from the snippet layer, which now imports them. Syntax unchanged: names and globs, `*`, numbers, ranges with a step, `^` to exclude, empty for every element. Polygon and point normals (`polygonNormal`, `primitiveNormals`, `pointNormals`) moved to the geometry layer too, for Group by normal; the viewport imports them.
- **A Group parm on the operations that work on elements**, as in Houdini. Transform has Group and Group Type (Guess from Group, Points, Primitives; Guess picks points only when the pattern names a point group and no primitive group); a primitive group moves its points. The Attribute Wrangle's Group is a pattern on its Run Over class (`RunOptions.group`): the snippet runs only for those elements, the others keep their values (a new attribute gets its default there). Copy to Points has Target Points. Generators, Merge and File Cache have none. Shared helpers: `src/operations/groupParms.ts`.
- **Blast** (`sop::blast::v1`) deletes a pattern's points or primitives, or with Delete Non Selected the rest. An empty Group deletes nothing. Deleting points takes their vertices and any primitive left with no vertices; deleting primitives also deletes the points only they used, unless Delete Unused Points is off.
- **Group** (`sop::groupcreate::v1`, label Group) makes a point or primitive group from the elements that pass every enabled test: a base pattern, a bounding box (a primitive needs all its points inside), a facing direction within a spread angle (point normals are `N` or the average of the primitives' normals), and a snippet expression (`@P.y > 0`, run as a wrangle over the class). It replaces, unions, intersects or subtracts a group of the same name.
- **The selection is viewport state, as in Houdini** (developer's choice). `mountViewport` keeps it (`ComponentSelection`: points or primitives, and their numbers); it is not in the graph or the undo history, and it is cleared when the shown geometry's point or primitive count changes. S enters select mode (2 points, 4 primitives, Esc back to view mode). In select mode a left click picks the nearest primitive under the pointer (ray against the polygons fan-triangulated as drawn) or the nearest point within 8 pixels; a left drag picks what is in the box (points, or primitives whose centre projects into it; hidden ones too). Shift adds, Ctrl/Cmd toggles, Ctrl+Shift removes; Alt + left drag tumbles. The pure parts are in `src/viewport/picking.ts`.
- **Commands make nodes.** Delete/Backspace over the viewport makes a Blast, G a Group, through `onSelectionCommand`: the viewport knows nothing of the graph, the app does (`selectionNode`, `src/app/selectionNode.ts`). The node goes after the display node, wired from it, with the picked numbers as its pattern (`0-2 5`), the right Group Type and the display flag, in one transaction; then the app places it under the display node and selects it (a second history entry).
- **Element numbers in the viewport**: two buttons in its corner draw point and primitive numbers as text over the canvas, at most 2000.
- **Label initials may repeat** (Box and Blast are both "b"): with the roadmap's nodes unique initials cannot hold, and Tab also finds a type by its name and aliases. The registry test no longer requires them unique.

Superseded in part by [ADR 0016](0016-selectors.md): G and Delete now start the made node's selector, and Enter picks for an existing node.

## Consequences

- One pattern syntax everywhere: parms, snippets and the viewport's generated patterns.
- Picking is a linear pass over the geometry per click, fine for modeling sizes; a spatial index can come with stage 6.
- Edges are not pickable yet, and a box pick ignores occlusion.
- Undoing a node made from a selection takes two steps (its place, then the node).

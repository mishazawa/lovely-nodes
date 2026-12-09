# 0018. Viewport display options, numbers, wireframe and camera views

Status: accepted, 2026-12-08. Decisions settled with the developer in the viewport overhaul plan (mishazawa/123dini#60, `docs/plans/viewport-overhaul.md` there); issues #54–#59.

## Context

The viewport drew loose points only, numbers through the mesh as DOM spans behind two corner buttons, one shading mode, and had no home view, no framing of a selection and no views along an axis.

## Decision

1. **Display toolbar** (#54): a vertical strip of icon buttons along the right edge of the viewport (as Houdini's display options bar; icons our own), replacing the `#pt` / `#prim` corner buttons. The gizmo goes in the top-right corner above it.
2. **Display options** (#55) are one plain object, `DisplayOptions`: `points` (every point as a dot), `pointNumbers`, `primitiveNumbers`, `shading` (`"wireframe" | "shaded" | "shadedWire"`). Kept in localStorage (read and written in try/catch; defaults when unavailable), not in the scene file. The camera is not saved.
3. **Hidden numbers** (#56): a number is drawn only when its element is not hidden by the mesh, decided with the depth buffer: after drawing, depth is read once a frame while numbers are on and compared with each label's depth. The decision is a pure function tested in Node; only `readPixels` is in the DOM edge. In wireframe every number is drawn. A primitive's number sits at the projection of its 3D centroid. Numbers are drawn on one 2D canvas over the viewport.
4. **Wireframe** (#57): `shading` cycles wireframe → shaded → shaded + wire (the look so far). In wireframe, edges and curves are drawn without faces and without depth occlusion.
5. **Views along an axis** (#58): the camera turns to look along the axis and frames the geometry; the projection stays perspective (amended by [ADR 0019](0019-orthographic-camera.md): axis views are orthographic). From the gizmo: front, back, left, right, top, bottom; dragging the gizmo tumbles. Keys: Space+2 top, Space+3 front, Space+4 right, Space+1 back to the free view before the last axis view.
6. **Keys** (#59) over the viewport: W cycles shading; H home (the default camera, everything framed); F frames the selection when there is one, else everything. Points and numbers have toolbar buttons only. S, 2, 3, 4, Esc, Enter, Delete and G keep their meaning; Space+digit does not collide with them.

## Not in scope

Orthographic projection, vertex numbers, attribute visualisation beyond `N` and `Cd`, the view saved in the scene file.

## Consequences

- `mountViewport` takes an optional `storage` (localStorage by default) and gives `displayOptions()` / `setDisplayOptions()`.
- The viewport reads back depth while numbers are on: a cost only then.

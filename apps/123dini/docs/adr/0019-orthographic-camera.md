# 0019. Orthographic camera

Status: accepted, 2026-12-08. Issue #85. Amends [ADR 0018](0018-viewport-display-options-and-views.md), decision 5.

## Context

The viewport had a perspective camera only; ADR 0018 left orthographic out and kept axis views perspective. Two questions were open: whether axis views switch to orthographic on their own (and tumbling switches back, as in Blender), and which key toggles the projection.

## Decision

- **`Camera` gains `projection`** (`"perspective" | "orthographic"`) **and `orthoHeight`**, the view's height in world units. In orthographic the size comes from `orthoHeight`; `distance` only places the eye (and near and far), so zooming never moves the eye into the geometry.
- `projectionMatrix`, `frameBounds` (sets both the distance and the height), `dolly` (orthographic: the height), `pan` (per pixel by the view height) and `cameraRay` (orthographic: parallel rays along the view) work in both. `withProjection` switches keeping the target's size on screen.
- **Depth in front of the eye** is one row (`depthRow`), not clip w (which is 1 in orthographic): `projectPoints`, `numberLabels` and the renderer's depth pass for hidden numbers use it, so picking and hidden numbers are right in both. `projectPoints` takes a `ScreenView` (`{ matrix, depth }`, from `screenView`).
- **Axis views are always orthographic**, and tumbling keeps the projection: the developer chose this over Blender's switch back. Perspective returns by hand (O, the toolbar), by Space+1 (the free view before the axis view, projection included) or by H (home is perspective).
- Top and bottom views look straight down and up; the view matrix takes the camera's own up vector, so it stays defined there. Tumbling still stops 1° short.
- **O** toggles the projection; a toolbar button too, on in orthographic. The projection is camera state, not a display option, and is not saved.

## Consequences

- An axis view shows true lengths and right angles, as a modeller expects of Top / Front / Right.
- The first tumble out of a top view stays orthographic, which can surprise someone used to Blender; O fixes it.

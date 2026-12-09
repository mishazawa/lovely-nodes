# 0014. Open polylines, and N and Cd in the viewport

Status: accepted, 2026-12-08. Issue #26. Settles the open flag that ADR 0006 deferred.

## Context

Until now every primitive was a closed polygon (ADR 0006), so there was no Line, no Curve, and `addprim(0, "polyline", …)` was refused. The viewport filled polygons as a fan from the first corner, which is wrong for concave ones, and ignored `N` and `Cd`. Stage 3 of the roadmap fixes all three.

## Decision

- **`primClosed: Uint8Array` is part of the topology** (developer's choice, over a reserved primitive attribute or a primitive type column): one byte per primitive, 1 for a closed polygon, 0 for an open polyline. Like `primStart` it is not an attribute, so `@` cannot reach or delete it. Every builder sets it: `polygonGeometry` takes it (all closed when absent), `geometryFromArrays` takes `open` (indices of the open ones), `appendPrimitives` takes one flag per new primitive, and merge, copy and removal carry it. `checkGeometry` checks its length and values.
- **Half-edges of an open polyline**: its last vertex starts none, so n corners make n − 1 half-edges; the first has no previous and the last no next (-1). `HalfEdgeIndex.starts` says which vertices start one. Neighbours (`pointNeighbourLists`) do not join an open polyline's ends.
- **`addprim(0, "polyline", …)`** makes an open polyline; `"poly"` stays a closed polygon.
- **Line** (`sop::line::v1`): Origin, Direction (default +Y), Length, Points; one open polyline. **Curve** (`sop::curve::v1`): Coordinates, a text parm of `x,y,z` points separated by spaces, and Close (developer's choice). Drawing a curve in the viewport is later work; it will write the same parm.
- **Ear clipping** (`triangulate`, `src/geometry/triangulate.ts`) replaces the fan for drawing, highlighting and picking: the polygon is projected onto the plane of its Newell normal and ears are cut; a polygon with no ear left (self-intersecting) is finished as a fan, so n corners always give n − 2 triangles in the polygon's winding.
- **The viewport reads `N` and `Cd`**, as Houdini does: a corner's normal is the vertex `N`, else the point `N`, else the polygon's flat normal; its colour is `Cd` of the vertex, point, primitive or detail, the first that has it as a vector. Open polylines are drawn as lines in their `Cd`, or a light grey; they are never filled and have no closing segment. A selected polyline is highlighted as lines; a click within 8 pixels of a polyline picks it, before a face behind or under it.
- **The spreadsheet's primitives table has a `closed` column** (0 or 1), read-only, after the primitive number.

## Known differences from Houdini (kept for now)

The developer chose to record these, not to change them:

- Without `N`, Houdini's viewport computes smooth normals with a cusp angle; we shade each polygon flat.
- Back faces are tinted red (ADR 0006); Houdini does not tint them by default.
- Houdini shows `closed` only as an intrinsic, behind its spreadsheet's intrinsics option; we always show the column.
- Marked `houdini-check`: that an open polyline's last vertex starts no half-edge and its ends' `hedge_next`/`hedge_prev` are -1, and what `pointhedge` gives for its end point.

## Consequences

- Every new topology builder must set `primClosed`; `checkGeometry` catches one that forgets.
- Operations that need triangles (later: Divide, booleans) reuse `triangulate`.
- Edge-based tools (PolyExtrude of edges, Resample) can now make and take open polylines.

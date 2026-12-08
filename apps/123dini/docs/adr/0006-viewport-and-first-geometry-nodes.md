# 0006. The viewport and the first geometry nodes

Status: accepted 2026-12-08. The three open decisions below were settled with the developer before building.

## Context

The next slice after the snippet language is the one ARCHITECTURE.md names: box, grid, transform, merge and copy to points, and a viewport that orbits and shows the mesh with its edges. Three of its open decisions stood in the way: where display normals come from, how vector parms (`t`, `r`, `s`) are stored while lovely-nodes has no parm tuples, and whether primitives may be open polylines.

## Decision

- **Display normals are flat, computed in the viewport.** `meshBuffers` (viewport layer, pure) gives every polygon one normal by Newell's method (robust for non-planar polygons; zero for a degenerate one) and fan-triangulates it from its first corner, so triangles do not share corners and the mesh looks faceted, as Houdini shows geometry without `N`. Operations do not write `N` for display. Later, an `N` on points or vertices takes precedence when present; a Normal node can then add one. Fan triangulation is right for convex polygons; concave ones need ear clipping later.
- **A vector parm is three float parms** named as Houdini names their components: `tx ty tz`, `rx ry rz`, `sx sy sz`, `px py pz`, `sizex sizey sizez` (`vectorParms` / `vectorParm` in `src/operations/declaration.ts`). Parm references such as `(ch ../box1/sizey)` already work and keep working when lovely-nodes gets tuples; switching then changes only declarations and the panel's layout.
- **Every primitive is a closed polygon, for now.** No open flag. The viewport fills polygons of 3+ vertices, draws a 2-vertex polygon as one segment, and draws points no vertex refers to as dots. A wrangle's `addprim(0, "polyline", …)` makes a closed polygon, as it did. The flag comes with the first node that needs it (Line, Curve, an edge extrude), as its own ADR.
- **Node names follow Houdini's internal ones** (ADR 0004): `box`, `grid`, `xform` (label Transform), `merge`, `copytopoints`.
- **Transform matrices are VEX's convention**: row-major, row vectors (`p * M`), degrees in parms; `composeTransform` follows Houdini's Transform Order and Rotate Order menus about a pivot. They live in the geometry layer (`transformMatrix.ts`) since operations may not import gl-matrix; the viewport uses gl-matrix for its own camera math. `N` turns by the normal matrix (inverse transpose) and keeps its length.
- **Merge has a multi-input** (lovely-nodes' `NodeType.multiInput`, its ADR 0008): no fixed inputs, an ordered list of wires with no gaps, merged in wire order. An operation declares it with `multiInput: { label, min }`; the adapter maps it, and the cook appends one input geometry per wire after the fixed inputs (`undefined` for a wire that leads to nothing, which Merge drops). Attributes and groups are the union; an element from an input without one gets the default. An attribute with different types in different inputs keeps the first input's type and the node warns. The detail takes each attribute from the first input that has it.
- **Copy to Points copies the whole source once per target point**, copy after copy, and places it as Houdini does: scale by `pscale` × `scale`, rotate by `orient` or else turn +Z to `N` with +Y towards `up` (default +Y), move to `P`. The toggle "Transform Using Target Point Orientations" off moves to `P` only. Target point attributes are not copied onto the copies yet; packing is out of scope.
- **Generators guard the page**: Grid caps at 4 million points, Copy to Points at 20 million, each with a warning, because cooks run on the main thread.
- **Viewport controls**: left drag tumbles, middle drag or Shift + left pans, right drag or Ctrl/Cmd + left and the wheel dolly, F frames the geometry. The first geometry with points is framed automatically; framing fits the narrower side of the viewport. The decision of which gesture a press makes is a pure function (`gestureFor`).

## Consequences

- No attribute is written for display, so a cook stays as small as the operation made it; computing normals costs the viewport one pass per cook.
- A curve or line workflow waits for the open flag.
- When lovely-nodes gets parm tuples, each declaration with `vectorParms` changes, and saved graphs keep their parm names.
- A saved Merge whose wires leave a gap (inputs 0 and 2 wired) is refused by lovely-nodes' load as `multi-input-gap`; contiguous wires load as they are.

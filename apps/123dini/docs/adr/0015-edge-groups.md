# 0015. Edge groups

Status: accepted, 2026-12-08. Issue #65. Needed by PolyBevel (#27).

## Context

PolyBevel works on edges, and so will later nodes (edge loops, creases, dissolve). Groups so far live on points, vertices and primitives (ADR 0013): a byte column per table. An edge has no row of its own: it is a pair of points joined by one or more primitives. Houdini keeps edge groups as sets of point pairs, names edges in patterns as `p3-7`, makes them in the Group node (type Edges, with an angle filter) and picks them in the viewport.

## Decision

- **An edge group is a set of unordered point pairs** (developer's choice, over a vertex group marking half-edges, and over pairs that only some operations carry). It lives on the geometry as `edgeGroups: ReadonlyMap<string, Int32Array>`: per name the pairs flattened `a0 b0 a1 b1 …`, each with a < b, sorted, no repeats (`normalizePairs`). Like Houdini's, a pair is not tied to primitives: it is an edge only while some primitive joins its points, and a pair that is not an edge is kept but selects nothing.
- **Operations carry edge groups.** A spread (`{ ...geometry, … }`) keeps them, which is right wherever point numbers are kept and new points are added after the old ones (Transform, Normal, Reverse, Divide, PolyExtrude, Clip, Subdivide). Where points are renumbered the pairs are remapped by one helper: `removeElements` (Blast, Delete, Clip's and PolyExtrude's clean-up), `fusePoints` (to the kept point), `mergeGeometries` and `copyGeometry` (moved by each part's first point). A pair that loses a point, or whose points become one, is dropped. Builders of new geometry start with none. `checkGeometry` checks the pairs. Geometry stored in the stash before this change is given empty edge groups on load.
- **The geometry's edges** (`geometryEdges`): every unordered pair of consecutive corners of a primitive (round the end for a closed polygon of three or more), sorted, once each, cached per geometry. Edges are numbered by their place in this list where a number is needed (the viewport's selection).
- **Edge patterns** (`edgePatternMask`): `p3-7` an edge, `p0-1-2-3` the edges along a path, `*` every edge, names and globs of edge groups, `^` to remove, empty for every edge; only edges of the geometry are selected. `edgesPattern` writes pairs back as `p0-1 p3-7`.
- **The Group node has a type Edges**: the base pattern is an edge pattern, Keep in Bounding Box keeps edges with both points inside, and a new Keep by Edge Angle keeps edges where the two faces sharing them meet at an angle between Min and Max (`edgeAngles`: the angle between the faces' normals, 0 when flat; an edge without exactly two faces fails it). Keep by Normal and by Expression do not apply to edges and warn. Initial Merge works as for the other types.
- **The viewport picks edges**: 3 enters edge selection (2 points, 4 primitives as before). A click takes the edge passing nearest within 8 pixels, a box the edges whose midpoints are inside, with the usual Shift, Ctrl and Ctrl+Shift. Picked edges are highlighted as lines. G makes an edge Group from them, its pattern their point pairs; Delete does nothing for edges (Blast works on points and primitives).

## Not yet

- Snippet functions for edge groups (`inedgegroup`, `setedgegroup`, `expandedgegroup`) and `@group_` for edges.
- Blast of edges (dissolve), the spreadsheet showing edges, primitive edges in patterns (`0e1`), edge numbers in the viewport.

## Consequences

- An operation that renumbers points must remap edge groups (`remapEdgeGroups`); one that only appends points keeps them by spreading. A new operation is checked against this rule like it is for `primClosed`.
- Picking an edge ignores occlusion, as box picks already do.

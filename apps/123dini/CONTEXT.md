# Context

The vocabulary of 123dini. Words follow Houdini's SOPs. Graph words (node, wire, parm, subnet, display flag, network) are lovely-nodes' and are defined in its CONTEXT.md.

**Geometry**
What flows along a wire between geometry nodes: four tables (points, vertices, primitives, detail) with their attributes and groups. Immutable: an operation makes a new one.

**Point**
A row of the points table: a position in space (the `P` attribute) plus its other point attributes. Points carry no connectivity of their own; vertices refer to them.

**Vertex**
A row of the vertices table: one corner of one primitive, referring to exactly one point. Several vertices (of neighbouring polygons) may refer to the same point. Per-corner data such as UVs on a seam lives on vertices.

**Primitive**
A row of the primitives table: a polygon, a closed loop of any number of vertices in winding order, or an open polyline, the same without the edge from the last vertex back to the first (`primClosed`). Its vertices are contiguous in the vertices table.

**Polyline**
An open primitive: its vertices joined in order, the ends not joined. Drawn as lines, never filled. Line and Curve make one; `addprim(0, "polyline", …)` too.

**Detail**
The table with exactly one row: attributes of the geometry as a whole.

**Element**
A row of any of the four tables. "Element class" names the table: point, vertex, primitive or detail.

**Attribute**
A named, typed column on one table: `float`, `vector2`, `vector` (three floats), `vector4`, `matrix2`, `matrix3`, `matrix`, `int` or `string`. Stored as a flat typed array. `P` is the point attribute holding positions.

**Group**
A named boolean column on points, vertices or primitives: which elements belong to the group. Groups are not attributes and have their own names per table.

**Edge** / **Edge group**
An edge is an unordered pair of points that some primitive joins as consecutive corners. An edge group is a named set of such pairs kept on the geometry (ADR 0015), not a column of a table; a pair whose points are no longer joined stays in the group but selects nothing. Edge patterns name edges as `p3-7`.

**Group pattern**
Text naming elements of one table: group names and globs (`left*`), numbers and ranges (`0-10:2`), `*` for all, `^` to exclude. An empty pattern is every element. Every node's Group parm takes one.

**Selection**
The points or primitives picked in the viewport (select mode, S). Not part of the graph and not undone; a command on it (Delete, G) makes a node that holds its numbers as a group pattern.

**Selector**
Picking for one node's group (Enter over the viewport, ADR 0016): the viewport shows the node's input, Enter writes the picks into the node's group parm, Esc leaves it as it was.

**Topology**
Which vertices make up each primitive, and which point each vertex refers to. Changes only when an operation adds or removes elements.

**Operation**
A pure function from input geometries and parm values to a new geometry, declared together with the data of its node type (inputs, parms, defaults, labels). Knows nothing of the graph or the UI. Houdini calls the node a SOP.

**Snippet**
Code in the snippet language, a VEX-compatible language of our own, held in a parm of a wrangle node or written as a parm expression.

**Wrangle**
A node that runs a snippet once per element of one element class of its input ("run over" points, vertices, primitives or detail) and outputs the changed geometry.

**Run over**
The element class a wrangle runs its snippet over: once per point, vertex or primitive, or once for the detail. It decides which element `@name` reads and writes, and where a read looks for the attribute.

**Element number values**
Read-only ints a snippet gets for the current element: `@ptnum`, `@vtxnum`, `@primnum` (its point, vertex and primitive), `@elemnum`, and the counts `@numpt`, `@numprim`, `@numvtx`, `@numelem`. Their meaning depends on the run-over class; -1 where there is none.

**Binding**
`@name` in a snippet: the attribute `name` of the current element, read from the input and written to the output. A prefix (`f@`, `v@`, `i@`, …) gives its type.

**Problem**
Something wrong a node reports as data, never thrown: a severity (error or warning), a message, and for a snippet a source range shown as `line:column`. The cook ties it to the node's path; the app lists it in the problems panel.

**Log**
Text a snippet printed with `printf` during a cook, kept per node and shown under the problems.

**Test Geometry / fixture**
A fixture is a small fixed geometry (a quad, a cube, a line of points, a grid) built in the geometry layer for tests. The Test Geometry node outputs one of them; it is a permanent node, not a stand-in.

**Stash / File Cache**
The stash is geometry stored by name, which the app keeps in memory. A File Cache node's Save to Cache button stores the geometry arriving at its input; with Load from Cache on, the node outputs the stash's geometry under its Cache Name, and the cook does not cook anything above it. With it off, the node passes its input through.

**Parm expression**
A parm value written as an expression (lovely-nodes' `{ expr }`), evaluated by the cook in the snippet language; `(ch path)` in it reads another parm.

**Cook**
Computing the geometry of a node: cook its inputs first, then run its operation on their results. The cook starts from the display node of the current network and goes upstream, reusing cached results of nodes that have not changed.

**Cache**
The last cooked geometry of each node, kept with what it was computed from, so an unchanged node is not computed again.

**Display node**
The node of the current network that holds the display flag; its cooked geometry is what the viewport shows. Inside a subnet it is the subnet's own display node.

**Viewport**
The 3D view of the display node's geometry, with an orbiting camera.

**Spreadsheet**
The table view of one element class of a node's geometry: one row per element, one column per attribute component.

**uv**
Texture coordinates: a `vector` attribute named `uv` (u, v and an unused third value), on vertices so a seam can give one point two uvs, else on points. UV Project writes it, UV Transform moves it, exporters write it ([ADR 0025](docs/adr/0025-uv-tools.md)).

**UV view**
The viewport's mode that shows the geometry laid out in uv instead of 3D: each vertex at (u, v), over the 0..1 square.

**Seam, island**
A seam is an edge where neighbouring polygons' vertices on the same points have different uv; an island is a piece of the surface whose uv is connected, bounded by seams.

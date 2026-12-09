# Geometry nodes

Every node 123dini registers besides lovely-nodes' subnets and dots. Generated from the operation declarations by `src/adapter/registry.test.ts`; do not edit by hand.

| Node | Name | Tab | What it does |
|---|---|---|---|
| [Add](#add) | `add` |  | Adds the points listed under Number of Points, after the input's points. |
| [Attribute Create](#attribute-create) | `attribcreate` | `ac` | Adds attributes, or sets existing ones, to a value on the elements of a group. |
| [Attribute Promote](#attribute-promote) | `attribpromote` | `ap` | Moves an attribute from one class to another, combining the values each new element gathers by Average, Minimum, Maximum, Sum, First or Last. |
| [Attribute Transfer](#attribute-transfer) | `attribtransfer` | `at` | Copies point attributes from the second input onto the nearest points of the first, blending neighbours within Blend Width. |
| [Attribute Wrangle](#attribute-wrangle) | `attribwrangle` | `aw` | Runs a snippet of VEX-compatible code over every point, vertex or primitive of the first input, or once over its detail. |
| [Blast](#blast) | `blast` |  | Deletes the points or primitives Group names, or with Delete Non Selected everything else. |
| [Block Begin](#block-begin) | `block_begin` | `bb` | Starts a For-Each loop: gives the loop's body its geometry for each iteration, as Method says. |
| [Block End](#block-end) | `block_end` | `be` | Ends a For-Each loop: runs the body between its Block Begin and itself once per iteration, by pieces of the geometry or a number of times, and outputs the last result or all of them merged. |
| [Block Metadata](#block-metadata) | `block_meta` | `bm` | The loop's iteration as detail attributes: iteration, numiterations, value and ivalue. |
| [Bound](#bound) | `bound` |  | Creates the axis-aligned bounding box of the input, or of a group of it, as a box of six quads, grown by Lower and Upper Padding. |
| [Box](#box) | `box` |  | Creates a box: 8 points shared by 6 four-sided polygons, each facing outward. |
| [Circle](#circle) | `circle` |  | Creates a circle as one polygon in a plane, or an arc of one as a polyline or a wedge. |
| [Clip](#clip) | `clip` |  | Cuts polygons and polylines by a plane and keeps the part above it, below it, or both. |
| [Copy to Points](#copy-to-points) | `copytopoints` | `ctp` | Puts a copy of the first input on every point of the second. |
| [Curve](#curve) | `curve` |  | Creates one polyline through the points listed in Coordinates, open unless Close is on. |
| [Divide](#divide) | `divide` |  | Splits polygons into convex pieces of at most a number of sides; with 3 it triangulates. |
| [File](#file) | `file` |  | Reads geometry from a Wavefront .obj file: polygons, polylines, uv, normals, point colours, and g/o names as primitive groups. |
| [File Cache](#file-cache) | `filecache` | `fc` | Freezes the geometry coming into it. |
| [Fuse](#fuse) | `fuse` |  | Merges points closer than a distance into one, at their average position, and cleans up what that leaves behind. |
| [Grid](#grid) | `grid` |  | Creates a flat grid of points joined by four-sided polygons. |
| [Group](#group) | `groupcreate` |  | Makes a point, primitive or edge group from the elements that pass every enabled test: a pattern, a bounding box, a facing direction, an expression, the angle at an edge. |
| [Line](#line) | `line` |  | Creates a straight open polyline: points evenly spaced from an origin along a direction. |
| [Measure](#measure) | `measure` |  | Stores each primitive's perimeter (or a polyline's length) or area in a primitive attribute. |
| [Merge](#merge) | `merge` |  | Combines the geometry of its inputs into one: the elements of the first wire, then the second, and so on. |
| [Mirror](#mirror) | `mirror` |  | Adds a mirrored copy of the geometry across a plane, facing out like the original, with the seam fused. |
| [Normal](#normal) | `normal` |  | Computes the normal attribute N from the faces, on points, vertices, primitives or the detail. |
| [Null](#null) | `null` |  | Passes its input through unchanged. |
| [PolyBevel](#polybevel) | `polybevel` |  | Bevels edges: the faces move back from each edge and a strip of quads, round or flat, takes its place. |
| [PolyExtrude](#polyextrude) | `polyextrude` |  | Extrudes faces along their normals into a front with side walls, and open polylines into ribbons. |
| [Reverse](#reverse) | `reverse` |  | Reverses the vertex order of primitives: polygons face the other way, polylines run from their other end. |
| [Scatter](#scatter) | `scatter` |  | Creates points spread over the input's polygons, evenly by area. |
| [Sort](#sort) | `sort` |  | Renumbers points and primitives: by vertex order, at random, along an axis or a vector, by an attribute, or reversed. |
| [Sphere](#sphere) | `sphere` |  | Creates a polygon sphere: a UV sphere of quads, or a subdivided icosahedron of triangles. |
| [Subdivide](#subdivide) | `subdivide` |  | Smooths polygons by Catmull-Clark subdivision: each level splits every face into quads and rounds the shape. |
| [Sweep](#sweep) | `sweep` |  | Carries a cross section along curves: ribbons, tubes, or the shapes of the second input. |
| [Switch](#switch) | `switch` |  | Passes on the geometry of one of its inputs, chosen by Select Input; the others are not cooked. |
| [Test Geometry](#test-geometry) | `testgeometry` | `tg` | Outputs one of a fixed set of small geometries: a quad, a cube, a line of points or a grid. |
| [Torus](#torus) | `torus` |  | Creates a torus of four-sided polygons around an axis. |
| [Tube](#tube) | `tube` |  | Creates a tube of four-sided polygons around an axis, open or with end caps; different radii make a cone. |
| [UV Project](#uv-project) | `uvproject` | `up` | Gives vertices a uv by projecting their points through a frame: planar, cylindrical, spherical or box. |
| [UV Transform](#uv-transform) | `uvtransform` | `ut` | Moves, rotates and scales uv about a pivot, as Transform does positions. |
| [Transform](#transform) | `xform` |  | Moves, rotates and scales the input geometry about a pivot. |

## Add

`sop::add::v1` · new nodes are named `add1`, `add2`, … · Tab finds it by `add`, `point`, `points`

Adds the points listed under Number of Points, after the input's points. Can delete the input's primitives and keep its points, and remove points no primitive uses.

**Inputs:**

- 0: Geometry, geometry, optional

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Delete Geometry But Keep Points | `keep` | toggle | `false` | Remove every primitive of the input (and its vertices); its points stay, with their attributes and groups. |
| Remove Unused Points | `remove` | toggle | `false` | Remove the input's points that no primitive uses. Points added here are kept. |
| Number of Points | `points` | multi | 0 | How many points to add, each with its own Use Point and Position. A multiparm: its count, then the block below once per instance, `#` standing for the instance number from 1. |
| Point # | `usept#` | toggle | `true` | Add this point; off leaves it out. |
| Position | `pt#` | float×3 | `0`, `0`, `0` | Where the point is. A tuple, stored as `pt#x`, `pt#y`… . |

## Attribute Create

`sop::attribcreate::v1` · new nodes are named `attribcreate1`, `attribcreate2`, … · Tab finds it by `ac`, `attribcreate`, `attribute`, `attributecreate`, `attrib`

Adds attributes, or sets existing ones, to a value on the elements of a group. Elements outside the group keep their value, or get Default on a new attribute.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Which elements of each attribute's Class to set: names, globs, numbers and ranges, `^` to exclude. Empty: every one. Not used for Detail. |
| Number of Attributes | `numattr` | multi | 1 | How many attributes to create, applied in order. A multiparm: its count, then the block below once per instance, `#` standing for the instance number from 1. |
| Name | `name#` | string | `attribute1` | The attribute's name: letters, digits and _, not starting with a digit. Empty: this entry does nothing. |
| Class | `class#` | menu | `point` | Which elements get the attribute. One of `detail` (Detail), `primitive` (Primitive), `point` (Point), `vertex` (Vertex). |
| Type | `type#` | menu | `float` | The attribute's type: as many components of Value as it has, or String. One of `float` (Float), `int` (Integer), `vector2` (Vector 2), `vector` (Vector 3), `vector4` (Vector 4), `string` (String). |
| Value | `value#` | float×4 | `0`, `0`, `0`, `0` | The value, as many components as the type has. A tuple, stored as `value#x`, `value#y`… . |
| Default | `default#` | float×4 | `0`, `0`, `0`, `0` | What elements outside the group get when the attribute is new. A tuple, stored as `default#x`, `default#y`… . |
| String | `string#` | string | (empty) | The value of a String attribute. |

## Attribute Promote

`sop::attribpromote::v1` · new nodes are named `attribpromote1`, `attribpromote2`, … · Tab finds it by `ap`, `attribpromote`, `promote`

Moves an attribute from one class to another, combining the values each new element gathers by Average, Minimum, Maximum, Sum, First or Last.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Original Name | `inname` | string | (empty) | The attribute to promote. |
| Original Class | `inclass` | menu | `point` | The class the attribute is on now. One of `detail` (Detail), `primitive` (Primitive), `point` (Point), `vertex` (Vertex). |
| New Class | `outclass` | menu | `primitive` | The class to move it to. One of `detail` (Detail), `primitive` (Primitive), `point` (Point), `vertex` (Vertex). |
| Promotion Method | `method` | menu | `average` | How the values a new element gathers become one: a primitive gathers its points' (or vertices'), a point the primitives' using it, the detail every element's. Strings take the first or last. One of `average` (Average), `min` (Minimum), `max` (Maximum), `sum` (Sum), `first` (First Match), `last` (Last Match). |
| New Name | `outname` | string | (empty) | The promoted attribute's name; empty keeps the original's. |
| Delete Original | `deleteoriginal` | toggle | `true` | Remove the attribute from the original class (never P on points). |

## Attribute Transfer

`sop::attribtransfer::v1` · new nodes are named `attribtransfer1`, `attribtransfer2`, … · Tab finds it by `at`, `attribtransfer`, `transfer`

Copies point attributes from the second input onto the nearest points of the first, blending neighbours within Blend Width.

**Inputs:**

- 0: Geometry, geometry, required — The geometry that gets the attributes.
- 1: Source, geometry, required — The geometry whose point attributes are copied.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Points | `pointattriblist` | string | `*` | Which point attributes to transfer: names and globs separated by spaces, `^` to exclude. P is never transferred. |
| Distance Threshold | `thresholddist` | toggle | `true` | Only use source points within Distance. |
| Distance | `threshold` | float | `10` | How far a source point may be. Points with none this near keep their value. |
| Blend Width | `blendwidth` | float | `0` | Source points up to this much farther than the nearest also count, weighted down with the extra distance. 0 takes the nearest only. Integers and strings always take the nearest. |

## Attribute Wrangle

`sop::attribwrangle::v1` · new nodes are named `attribwrangle1`, `attribwrangle2`, … · Tab finds it by `aw`, `attribwrangle`, `wrangle`, `snippet`

Runs a snippet of VEX-compatible code over every point, vertex or primitive of the first input, or once over its detail. Reads and writes attributes with `@name`.

**Inputs:**

- 0: Input 1, geometry, required — The geometry the snippet runs over; `@name` reads and writes it.
- 1: Input 2, geometry, optional — Read with `@opinput1_name`, or `point(1, …)` and the other geometry functions.
- 2: Input 3, geometry, optional — Read with `@opinput2_name`, or `point(2, …)` and the other geometry functions.
- 3: Input 4, geometry, optional — Read with `@opinput3_name`, or `point(3, …)` and the other geometry functions.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Which elements of the Run Over class the snippet runs for: group names, globs, numbers and ranges, `^` to exclude. Empty: every element. The others keep their values. |
| Run Over | `class` | menu | `points` | Which elements the snippet runs once for: every point, vertex or primitive of the first input, or the detail once. `@name` reads and writes that class. One of `detail` (Detail (only once)), `primitives` (Primitives), `points` (Points), `vertices` (Vertices). |
| Snippet | `snippet` | string | `@P.y += 0.1;` | The snippet to run, in the VEX-compatible snippet language. `@P` is the current element's position, `@ptnum` its number; `ch("name")` reads a parm of this node. |

## Blast

`sop::blast::v1` · new nodes are named `blast1`, `blast2`, … · Tab finds it by `blast`, `delete`, `remove`

Deletes the points or primitives Group names, or with Delete Non Selected everything else. A primitive left with no vertices goes too.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | What to delete: group names, globs, numbers and ranges, `^` to exclude. Empty deletes nothing (everything with Delete Non Selected). |
| Group Type | `grouptype` | menu | `guess` | Whether Group names points or primitives. Guess: points when it names a point group and no primitive group, else primitives. One of `guess` (Guess from Group), `points` (Points), `prims` (Primitives). |
| Delete Non Selected | `negate` | toggle | `false` | Keep what Group names and delete the rest. |
| Delete Unused Points | `removeunused` | toggle | `true` | When deleting primitives, also delete the points only they used. Points no primitive used before stay. |

## Block Begin

`sop::block_begin::v1` · new nodes are named `block_begin1`, `block_begin2`, … · Tab finds it by `bb`, `block_begin`, `foreach`, `for each`, `loop`, `begin`

Starts a For-Each loop: gives the loop's body its geometry for each iteration, as Method says. Pairs with the Block End that Block Path names.

**Inputs:**

- 0: Geometry, geometry, optional — What the loop starts from, and what it splits into pieces when the Block End has no Pieces input.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Block Path | `blockpath` | node | (empty) | The Block End this node belongs to, a path from this node (`../foreach_end1`). |
| Method | `method` | menu | `feedback` | What the body gets each iteration: the last iteration's result (the input on the first), the piece of this iteration, or the input unchanged. One of `feedback` (Fetch Feedback), `piece` (Fetch Piece or Point), `input` (Fetch Input). |

## Block End

`sop::block_end::v1` · new nodes are named `block_end1`, `block_end2`, … · Tab finds it by `be`, `block_end`, `foreach`, `for each`, `loop`, `end`

Ends a For-Each loop: runs the body between its Block Begin and itself once per iteration, by pieces of the geometry or a number of times, and outputs the last result or all of them merged.

**Inputs:**

- 0: Body, geometry, required — The end of the loop's body: its result for one iteration.
- 1: Pieces, geometry, optional — The geometry to split into pieces; unwired, the Block Begin's input.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Iteration Method | `itermethod` | menu | `pieces` | Once per piece of the geometry, or a fixed number of times. One of `pieces` (By Pieces or Points), `count` (By Count). |
| Gather Method | `method` | menu | `feedback` | Output the last iteration's result, or every iteration's result merged together. One of `feedback` (Feedback Each Iteration), `merge` (Merge Each Iteration). |
| Piece Elements | `class` | menu | `primitive` | What a piece is made of: primitives (with their points) or single points. One of `primitive` (Primitives), `point` (Points). |
| Use Piece Attribute | `useattrib` | toggle | `false` | On: elements with the same value of Piece Attribute are one piece. Off: every element is a piece of its own. |
| Piece Attribute | `attrib` | string | `name` | The int or string attribute (of the Piece Elements) whose values make the pieces. |
| Iterations | `iterations` | int | `10` | By Count: how many times the body runs. |
| Start Value | `startvalue` | float | `0` | By Count: the metadata value of the first iteration. |
| Increment | `increment` | float | `1` | By Count: how much the metadata value grows each iteration. |
| Single Pass | `dosinglepass` | toggle | `false` | Run only one iteration, Single Pass Offset, to look at it alone. |
| Single Pass Offset | `singlepass` | int | `0` | The iteration Single Pass runs, from 0. |

## Block Metadata

`sop::block_meta::v1` · new nodes are named `block_meta1`, `block_meta2`, … · Tab finds it by `bm`, `block_meta`, `foreach count`, `metadata`, `iteration`

The loop's iteration as detail attributes: iteration, numiterations, value and ivalue. Wire it into a wrangle (detail(1, "iteration")) or read it in a parm expression (detail("../foreach_count1", "iteration", 0)).

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Block Path | `blockpath` | node | (empty) | The Block End this node belongs to, a path from this node (`../foreach_end1`). |

## Bound

`sop::bound::v1` · new nodes are named `bound1`, `bound2`, … · Tab finds it by `bound`, `bbox`, `boundingbox`

Creates the axis-aligned bounding box of the input, or of a group of it, as a box of six quads, grown by Lower and Upper Padding.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Which points or primitives to bound (the points of the primitives). Empty: everything. |
| Group Type | `grouptype` | menu | `guess` | Whether Group names points or primitives. Guess: points when it names a point group and no primitive group, else primitives. One of `guess` (Guess from Group), `points` (Points), `prims` (Primitives). |
| Lower Padding | `minpad` | float×3 | `0`, `0`, `0` | How far to move the low corner out along each axis. A tuple, stored as `minpadx`, `minpady`… . |
| Upper Padding | `maxpad` | float×3 | `0`, `0`, `0` | How far to move the high corner out along each axis. A tuple, stored as `maxpadx`, `maxpady`… . |

## Box

`sop::box::v1` · new nodes are named `box1`, `box2`, … · Tab finds it by `box`, `cube`

Creates a box: 8 points shared by 6 four-sided polygons, each facing outward.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Size | `size` | float×3 | `1`, `1`, `1` | The box's extent along each axis before the uniform scale. A tuple, stored as `sizex`, `sizey`… . |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the box is. A tuple, stored as `tx`, `ty`… . |
| Uniform Scale | `scale` | float | `1` | Multiplies every size. |

## Circle

`sop::circle::v1` · new nodes are named `circle1`, `circle2`, … · Tab finds it by `circle`

Creates a circle as one polygon in a plane, or an arc of one as a polyline or a wedge.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Radius X | `radx` | float | `1` | The radius along the plane's first axis. |
| Radius Y | `rady` | float | `1` | The radius along the plane's second axis. |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the circle is. A tuple, stored as `tx`, `ty`… . |
| Orientation | `orient` | menu | `xy` | The plane the shape lies in. It faces +Z, +X or +Y. One of `xy` (XY Plane), `yz` (YZ Plane), `zx` (ZX Plane). |
| Divisions | `divs` | int | `12` | Segments of the circle, or of the arc; at least 3 for a closed circle, 1 for an arc. |
| Arc Type | `arc` | menu | `closed` | Closed: the whole circle, one polygon. Open Arc: an open polyline from Begin Angle to End Angle. Sliced Arc: that arc closed through the centre. One of `closed` (Closed), `openarc` (Open Arc), `slicedarc` (Sliced Arc). |
| Begin Angle | `angle1` | float | `0` | Arcs only: where the arc starts, in degrees from the plane's first axis. |
| End Angle | `angle2` | float | `360` | Arcs only: where the arc ends, in degrees. |

## Clip

`sop::clip::v1` · new nodes are named `clip1`, `clip2`, … · Tab finds it by `clip`, `cut`, `slice`

Cuts polygons and polylines by a plane and keeps the part above it, below it, or both.

**Inputs:**

- 0: Geometry, geometry, required — The geometry to clip.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to clip: a pattern, empty for all. The others are kept whole. |
| Keep | `clipop` | menu | `above` | Which part to keep. Above is the side the direction points to; All splits the primitives on the plane and keeps both sides. One of `above` (Primitives Above the Plane), `below` (Primitives Below the Plane), `both` (All Primitives). |
| Origin | `origin` | float×3 | `0`, `0`, `0` | A point on the plane. A tuple, stored as `originx`, `originy`… . |
| Direction | `dir` | float×3 | `0`, `1`, `0` | The plane's normal, pointing to the side called above; only its direction counts. A tuple, stored as `dirx`, `diry`… . |
| Distance | `dist` | float | `0` | Moves the plane from the origin along the direction. |
| Create Groups | `creategroups` | toggle | `false` | Put the kept pieces in primitive groups by side. |
| Above Group | `abovegroup` | string | `above` | The group of the pieces above the plane. |
| Below Group | `belowgroup` | string | `below` | The group of the pieces below the plane. |

## Copy to Points

`sop::copytopoints::v1` · new nodes are named `copytopoints1`, `copytopoints2`, … · Tab finds it by `ctp`, `copytopoints`, `copy`, `instance`, `scatter copies`

Puts a copy of the first input on every point of the second. Copies are scaled by the target points' pscale and scale, turned by orient or by N and up, and moved to P.

**Inputs:**

- 0: Geometry to Copy, geometry, required
- 1: Target Points, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Target Points | `targetgroup` | string | (empty) | Which points of the second input get a copy: point group names, globs, numbers and ranges, `^` to exclude. Empty: every point. |
| Transform Using Target Point Orientations | `transform` | toggle | `true` | On: copies are scaled and turned by pscale, scale, orient, N and up. Off: copies are only moved to P. |

## Curve

`sop::curve::v1` · new nodes are named `curve1`, `curve2`, … · Tab finds it by `curve`

Creates one polyline through the points listed in Coordinates, open unless Close is on.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Coordinates | `coords` | string | `0,0,0 1,0,0 1,0,1` | The points, separated by spaces, each as x,y,z (missing components are 0), e.g. 0,0,0 1,0,0 1,1,0. |
| Close | `close` | toggle | `false` | Join the last point back to the first: a closed polygon instead of an open polyline. |

## Divide

`sop::divide::v1` · new nodes are named `divide1`, `divide2`, … · Tab finds it by `divide`, `triangulate`

Splits polygons into convex pieces of at most a number of sides; with 3 it triangulates.

**Inputs:**

- 0: Geometry, geometry, required — The geometry whose polygons are divided; open polylines pass through.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to divide: a pattern, empty for all. |
| Convex Polygons | `convex` | toggle | `true` | Split polygons into convex pieces. Off: the geometry passes through. |
| Maximum Edges | `numedges` | int | `3` | The most sides a piece may have, at least 3. A convex polygon with no more sides stays as it is. |

## File

`sop::file::v1` · new nodes are named `file1`, `file2`, … · Tab finds it by `file`, `import`, `obj`, `read`, `load`

Reads geometry from a Wavefront .obj file: polygons, polylines, uv, normals, point colours, and g/o names as primitive groups.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Geometry File | `file` | string | (empty) | The name of the file read, set by Open File…. Its geometry is kept in this browser. |
| Open File… | `openfile` | button | none | Pick a Wavefront .obj file to read. Opening a file of the same name again replaces what was read. A button: pressing it tells the host, which does the work. |

## File Cache

`sop::filecache::v1` · new nodes are named `filecache1`, `filecache2`, … · Tab finds it by `fc`, `filecache`, `cache`, `stash`, `freeze`

Freezes the geometry coming into it. Save to Cache stores the input; with Load from Cache on, the node outputs the stored geometry and nothing above it is cooked, so a change upstream does not reach the nodes below. Off, it passes its input through.

**Inputs:**

- 0: Geometry to cache, geometry, optional — The geometry Save to Cache stores, and that passes through while Load from Cache is off.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Load from Cache | `loadfromcache` | toggle | `false` | On: output the geometry stored under Cache Name, and do not cook the nodes above this one. Off: pass the input through unchanged. |
| Cache Name | `cachename` | string | (empty) | The name the geometry is stored under. File Cache nodes with the same name share it. The cache is kept in memory and is lost when the page reloads. |
| Save to Cache | `savetocache` | button | none | Cooks the input and stores its geometry under Cache Name, replacing what was stored there. A button: pressing it tells the host, which does the work. |

## Fuse

`sop::fuse::v1` · new nodes are named `fuse1`, `fuse2`, … · Tab finds it by `fuse`, `consolidate`, `weld`

Merges points closer than a distance into one, at their average position, and cleans up what that leaves behind.

**Inputs:**

- 0: Geometry, geometry, required — The geometry whose near points are fused.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Points that may fuse: a pattern, empty for all. |
| Snap Distance | `dist` | float | `0.001` | Points this close or closer fuse, chains of them too. The kept point is the lowest-numbered one, with its attributes. |
| Remove Degenerate Primitives | `deldegen` | toggle | `true` | Remove polygons left with fewer than 3 corners and polylines with fewer than 2. Repeated vertices are always removed. |

## Grid

`sop::grid::v1` · new nodes are named `grid1`, `grid2`, … · Tab finds it by `grid`, `plane`

Creates a flat grid of points joined by four-sided polygons. With fewer than 2 rows or columns it makes points only.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Orientation | `orient` | menu | `zx` | The plane the grid lies in. Its polygons face +Z, +X or +Y. One of `xy` (XY Plane), `yz` (YZ Plane), `zx` (ZX Plane). |
| Size X | `sizex` | float | `10` | The extent along the plane's first axis (X for XY and ZX, Y for YZ). |
| Size Y | `sizey` | float | `10` | The extent along the plane's second axis (Y for XY, Z for YZ and ZX). |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the grid is. A tuple, stored as `tx`, `ty`… . |
| Rows | `rows` | int | `10` | Points along the second axis, at least 1. |
| Columns | `cols` | int | `10` | Points along the first axis, at least 1. |

## Group

`sop::groupcreate::v1` · new nodes are named `groupcreate1`, `groupcreate2`, … · Tab finds it by `groupcreate`, `group`, `group create`, `select`

Makes a point, primitive or edge group from the elements that pass every enabled test: a pattern, a bounding box, a facing direction, an expression, the angle at an edge.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group Name | `groupname` | string | `group1` | The group to make: letters, digits and underscores, not starting with a digit. |
| Group Type | `grouptype` | menu | `prims` | Whether the new group holds points, primitives or edges (pairs of points joined by a primitive). One of `points` (Points), `prims` (Primitives), `edges` (Edges). |
| Initial Merge | `mergeop` | menu | `replace` | What to do with a group of the same name already on the input. One of `replace` (Replace Existing), `union` (Union with Existing), `intersect` (Intersect with Existing), `subtract` (Subtract from Existing). |
| Base Group | `groupbase` | toggle | `true` | Test the elements against a pattern. |
| Base Pattern | `basegroup` | string | (empty) | Group names, globs, numbers and ranges, `^` to exclude; for edges `p3-7` and paths `p0-1-2`. Empty: every element. |
| Keep in Bounding Box | `groupbounding` | toggle | `false` | Keep points inside the box, or primitives with every point inside. |
| Box Size | `size` | float×3 | `1`, `1`, `1` | The box's size along each axis. A tuple, stored as `sizex`, `sizey`… . |
| Box Center | `t` | float×3 | `0`, `0`, `0` | The box's center. A tuple, stored as `tx`, `ty`… . |
| Keep by Normal | `groupnormal` | toggle | `false` | Keep elements facing within the spread angle of a direction. |
| Direction | `dir` | float×3 | `0`, `1`, `0` | The direction elements should face. A tuple, stored as `dirx`, `diry`… . |
| Spread Angle | `angle` | float | `20` | Degrees an element's normal may turn away from Direction. |
| Keep by Edge Angle | `groupedgeangle` | toggle | `false` | Edges only: keep edges where the two faces sharing them meet at an angle in the range (0 where they lie flat). |
| Min Edge Angle | `minedgeangle` | float | `20` | The smallest angle, in degrees, between the faces' normals. |
| Max Edge Angle | `maxedgeangle` | float | `180` | The largest angle, in degrees, between the faces' normals. |
| Keep by Expression | `groupexpression` | toggle | `false` | Keep elements for which the expression is non-zero. |
| Expression | `expression` | string | `@P.y > 0` | A snippet expression evaluated for each element, as in an Attribute Wrangle running over the group's class (`@P`, `@ptnum`, `@primnum`, …). |

## Line

`sop::line::v1` · new nodes are named `line1`, `line2`, … · Tab finds it by `line`, `polyline`

Creates a straight open polyline: points evenly spaced from an origin along a direction.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Origin | `origin` | float×3 | `0`, `0`, `0` | Where the line starts. A tuple, stored as `originx`, `originy`… . |
| Direction | `dir` | float×3 | `0`, `1`, `0` | The way the line runs from its origin; only its direction counts, not its length. A tuple, stored as `dirx`, `diry`… . |
| Length | `dist` | float | `1` | The distance from the first point to the last. |
| Points | `points` | int | `2` | How many points, at least 1; with one there is only the origin. |

## Measure

`sop::measure::v1` · new nodes are named `measure1`, `measure2`, … · Tab finds it by `measure`, `area`, `perimeter`, `length`

Stores each primitive's perimeter (or a polyline's length) or area in a primitive attribute.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Measure | `measure` | menu | `perimeter` | Perimeter: the length round a polygon, or along an open polyline. Area: a polygon's area (0 for polylines). One of `perimeter` (Perimeter / Length), `area` (Area). |
| Attribute Name | `attribname` | string | (empty) | The attribute to write; empty uses the measure's name, `perimeter` or `area`. |

## Merge

`sop::merge::v1` · new nodes are named `merge1`, `merge2`, … · Tab finds it by `merge`, `combine`

Combines the geometry of its inputs into one: the elements of the first wire, then the second, and so on. Attributes and groups are the union of the inputs'; elements from an input without one get its default.

**Inputs:**

- 0 on: multi-input, Geometry, any number of geometry, in wire order

**Outputs:**

- 0: Geometry, geometry

**Parms:** none.

## Mirror

`sop::mirror::v1` · new nodes are named `mirror1`, `mirror2`, … · Tab finds it by `mirror`, `symmetry`

Adds a mirrored copy of the geometry across a plane, facing out like the original, with the seam fused.

**Inputs:**

- 0: Geometry, geometry, required — The geometry to mirror.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to mirror: a pattern, empty for all. The rest of the input is kept as it is. |
| Origin | `origin` | float×3 | `0`, `0`, `0` | A point on the mirror plane. A tuple, stored as `originx`, `originy`… . |
| Direction | `dir` | float×3 | `1`, `0`, `0` | The mirror plane's normal; only its direction counts, not its length. A tuple, stored as `dirx`, `diry`… . |
| Distance | `dist` | float | `0` | Moves the plane from the origin along the direction. |
| Keep Original | `keepOriginal` | toggle | `true` | Keep the input and add the copy after it; off: only the copy. |
| Consolidate Seam | `consolidatepts` | toggle | `true` | Fuse points of the original and the copy that meet on the plane. |
| Seam Tolerance | `consolidatetol` | float | `0.001` | How close to the plane, and to each other, seam points must be to fuse. |
| Create Output Group | `createoutputgroup` | toggle | `false` | Put the copy's primitives in a primitive group. |
| Output Group | `outputgroup` | string | `mirrored` | The name of that group. |

## Normal

`sop::normal::v1` · new nodes are named `normal1`, `normal2`, … · Tab finds it by `normal`, `normals`, `facet`

Computes the normal attribute N from the faces, on points, vertices, primitives or the detail.

**Inputs:**

- 0: Geometry, geometry, required — The geometry to add N to; only closed polygons count as faces.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives whose normals are computed: a pattern, empty for all. Other faces do not count, and elements away from these keep their N. |
| Add Normals To | `type` | menu | `vertices` | Where N goes. Vertices keep edges sharper than the Cusp Angle hard; points are smooth everywhere. One of `points` (Points), `vertices` (Vertices), `primitives` (Primitives), `detail` (Detail). |
| Cusp Angle | `cuspangle` | float | `60` | Vertices only: faces meeting at a sharper angle than this, in degrees, keep a hard edge. 180 smooths everything, 0 gives flat faces. |
| Weighting Method | `method` | menu | `angle` | How much each face around a point counts: the same, by its corner's angle there, or by its area. One of `equal` (Each Vertex Equally), `angle` (By Vertex Angle), `area` (By Face Area). |

## Null

`sop::null::v1` · new nodes are named `null1`, `null2`, … · Tab finds it by `null`, `output`, `out`

Passes its input through unchanged. Useful as a named output or a marker in the network.

**Inputs:**

- 0: Geometry, geometry, optional

**Outputs:**

- 0: Geometry, geometry

**Parms:** none.

## PolyBevel

`sop::polybevel::v1` · new nodes are named `polybevel1`, `polybevel2`, … · Tab finds it by `polybevel`, `bevel`, `chamfer`, `fillet`

Bevels edges: the faces move back from each edge and a strip of quads, round or flat, takes its place.

**Inputs:**

- 0: Geometry, geometry, required — The polygons whose edges are beveled.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Edges to bevel: an edge pattern (`p3-7`, paths `p0-1-2`, edge group names, `^`), empty for every edge. Only edges between two faces are beveled. |
| Ignore Flat Edges | `ignoreflat` | toggle | `true` | Leave edges whose two faces meet at less than the Flat Angle. |
| Flat Angle | `flatangle` | float | `2` | Degrees between the faces' normals below which an edge counts as flat. |
| Distance | `offset` | float | `0.1` | How far the faces move back from each beveled edge; at most half of an edge they slide along. |
| Divisions | `divisions` | int | `1` | Quads across each bevel, at least 1. |
| Profile Shape | `profileshape` | menu | `round` | With more than one division: a round fillet between the faces, or a flat chamfer. One of `round` (Round), `flat` (Flat). |

## PolyExtrude

`sop::polyextrude::v1` · new nodes are named `polyextrude1`, `polyextrude2`, … · Tab finds it by `polyextrude`, `extrude`

Extrudes faces along their normals into a front with side walls, and open polylines into ribbons.

**Inputs:**

- 0: Geometry, geometry, required — The geometry whose faces and polylines are extruded.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to extrude: a pattern, empty for all. Closed polygons extrude as faces, open polylines as ribbons. |
| Divide Into | `splittype` | menu | `components` | Connected Components: faces sharing an edge move as one piece, with walls only round its outline. Individual Elements: every face on its own. One of `components` (Connected Components), `elements` (Individual Elements). |
| Distance | `dist` | float | `0` | How far the front moves: faces along their normals, polylines along point N, else up (+Y). |
| Inset | `inset` | float | `0` | Faces only: how far the front's outline moves in along the face; negative moves it out. |
| Twist | `twist` | float | `0` | Faces only: degrees the front turns about its piece's normal. |
| Divisions | `divs` | int | `1` | Rings of side walls between the back and the front, at least 1. |
| Output Front | `outputfront` | toggle | `true` | Keep the extruded faces (or the moved polyline) as the front. |
| Output Back | `outputback` | toggle | `false` | Also keep a copy of the original faces (or polyline), facing the other way, so the extrusion is closed. |
| Output Side | `outputside` | toggle | `true` | Make the side walls. |
| Front Group | `frontgroup` | string | `extrudeFront` | The primitive group of the front; empty for none. |
| Side Group | `sidegroup` | string | `extrudeSide` | The primitive group of the side walls; empty for none. |
| Back Group | `backgroup` | string | `extrudeBack` | The primitive group of the back, made with Output Back; empty for none. |

## Reverse

`sop::reverse::v1` · new nodes are named `reverse1`, `reverse2`, … · Tab finds it by `reverse`, `flip`

Reverses the vertex order of primitives: polygons face the other way, polylines run from their other end.

**Inputs:**

- 0: Geometry, geometry, required — The geometry whose primitives are reversed.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to reverse: a pattern, empty for all. |
| Reverse Normals | `revnormals` | toggle | `true` | Also negate a vector N on the reversed primitives and their vertices, so it keeps matching their facing. Point N is left alone: a point may be shared. |

## Scatter

`sop::scatter::v1` · new nodes are named `scatter1`, `scatter2`, … · Tab finds it by `scatter`, `points`, `distribute`

Creates points spread over the input's polygons, evenly by area. The same Global Seed gives the same points.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to scatter on: a pattern, empty for all. Open polylines get none. |
| Total Count | `npts` | int | `1000` | How many points to make. |
| Global Seed | `seed` | float | `0` | Another seed gives another spread. |
| Output Source Primitive | `sourceprim` | toggle | `false` | Add a point attribute `sourceprim`: the primitive each point lies on. |

## Sort

`sop::sort::v1` · new nodes are named `sort1`, `sort2`, … · Tab finds it by `sort`, `reorder`, `renumber`

Renumbers points and primitives: by vertex order, at random, along an axis or a vector, by an attribute, or reversed.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Point Sort | `ptsort` | menu | `none` | How to renumber points. By Vertex Order: in the order primitives first use them. One of `none` (No Change), `vertex` (By Vertex Order), `random` (Random), `x` (By X), `y` (By Y), `z` (By Z), `vector` (Along Vector), `attribute` (By Attribute), `reverse` (Reverse). |
| Point Seed | `pointseed` | float | `0` | The seed of Random for points. |
| Point Vector | `pointdir` | float×3 | `0`, `0`, `0` | The direction Along Vector sorts points by. A tuple, stored as `pointdirx`, `pointdiry`… . |
| Point Attribute | `pointattrib` | string | (empty) | The point attribute By Attribute sorts by (its first component). |
| Reverse Point Sort | `pointrev` | toggle | `false` | Turn the point order round after sorting. |
| Primitive Sort | `primsort` | menu | `none` | How to renumber primitives; positions are their centroids. One of `none` (No Change), `random` (Random), `x` (By X), `y` (By Y), `z` (By Z), `vector` (Along Vector), `attribute` (By Attribute), `reverse` (Reverse). |
| Primitive Seed | `primseed` | float | `0` | The seed of Random for primitives. |
| Primitive Vector | `primdir` | float×3 | `0`, `0`, `0` | The direction Along Vector sorts primitives by. A tuple, stored as `primdirx`, `primdiry`… . |
| Primitive Attribute | `primattrib` | string | (empty) | The primitive attribute By Attribute sorts by (its first component). |
| Reverse Primitive Sort | `primrev` | toggle | `false` | Turn the primitive order round after sorting. |

## Sphere

`sop::sphere::v1` · new nodes are named `sphere1`, `sphere2`, … · Tab finds it by `sphere`, `ball`

Creates a polygon sphere: a UV sphere of quads, or a subdivided icosahedron of triangles.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Primitive Type | `type` | menu | `polymesh` | Polygon Mesh: rings of quads, triangles at the poles (Rows, Columns). Polygon: a subdivided icosahedron, all triangles (Frequency). One of `polymesh` (Polygon Mesh), `poly` (Polygon). |
| Radius | `rad` | float×3 | `1`, `1`, `1` | The radius along each world axis: unequal radii make an ellipsoid. A tuple, stored as `radx`, `rady`… . |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the sphere is. A tuple, stored as `tx`, `ty`… . |
| Orientation | `orient` | menu | `y` | The axis the shape is built around. One of `x` (X Axis), `y` (Y Axis), `z` (Z Axis). |
| Frequency | `freq` | int | `2` | Polygon only: each icosahedron edge is cut into this many parts; 20 × Frequency² triangles. |
| Rows | `rows` | int | `13` | Polygon Mesh only: rings from pole to pole, the poles included; at least 3. |
| Columns | `cols` | int | `24` | Polygon Mesh only: points around each ring; at least 3. |

## Subdivide

`sop::subdivide::v1` · new nodes are named `subdivide1`, `subdivide2`, … · Tab finds it by `subdivide`, `catmull`, `smooth`

Smooths polygons by Catmull-Clark subdivision: each level splits every face into quads and rounds the shape.

**Inputs:**

- 0: Geometry, geometry, required — The polygons to subdivide.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Faces to subdivide: a pattern, empty for all. Points of other primitives stay where they are. |
| Depth | `iterations` | int | `1` | How many levels of subdivision, at most 6; each has four times the faces. |
| Boundary | `vtxboundary` | menu | `edgecorner` | On an open surface the border stays a smooth curve through its points' neighbours. Edges and Corners also keeps a point of a single face where it is; Edges Only rounds it off. One of `edgecorner` (Edges and Corners), `edge` (Edges Only). |

## Sweep

`sop::sweep::v1` · new nodes are named `sweep1`, `sweep2`, … · Tab finds it by `sweep`, `tube along curve`, `extrude along curve`

Carries a cross section along curves: ribbons, tubes, or the shapes of the second input.

**Inputs:**

- 0: Backbone Curves, geometry, required — The curves to sweep along: polylines, or closed polygons as closed curves. A point up (else N) sets the section's up.
- 1: Cross Sections, geometry, optional — With Surface Shape set to Second Input: each primitive is swept, its XY plane across the curve.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Surface Shape | `surfaceshape` | menu | `tube` | The cross section: every primitive of the second input, or a built-in shape of Width. One of `input` (Second Input Cross Sections), `ribbon` (Ribbon), `square` (Square Tube), `tube` (Round Tube). |
| Width | `width` | float | `0.2` | Built-in shapes: the ribbon's width, the square's side, the tube's diameter. |
| Columns | `cols` | int | `8` | Built-in shapes: segments across the ribbon, points round the tube. The square has four. |
| Scale | `scale` | float | `1` | Scales the cross section. |
| Twist | `twist` | float | `0` | Degrees the section turns from the start of each curve to its end. |
| Roll | `roll` | float | `0` | Degrees the section is turned about the curve everywhere. |
| End Caps | `endcaps` | toggle | `false` | Close a closed section with a polygon at both ends of an open curve. |

## Switch

`sop::switch::v1` · new nodes are named `switch1`, `switch2`, … · Tab finds it by `switch`, `choose`, `select`

Passes on the geometry of one of its inputs, chosen by Select Input; the others are not cooked.

**Inputs:**

- 0 on: multi-input, Input, any number of geometry, in wire order

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Select Input | `input` | int | `0` | Which wire to pass on, 0 for the first. Past the last wire, the last; below 0, the first. |

## Test Geometry

`sop::testgeometry::v1` · new nodes are named `testgeometry1`, `testgeometry2`, … · Tab finds it by `tg`, `testgeometry`, `fixture`, `sample`

Outputs one of a fixed set of small geometries: a quad, a cube, a line of points or a grid. The same shapes the tests use, handy for trying out other nodes.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Shape | `shape` | menu | `grid` | Which geometry to output: a unit quad (4 points), a unit cube (8 points, 6 quads), a line of 5 points with no primitives, or a 3 × 3 grid of points with 4 quads. One of `quad` (Quad), `cube` (Cube), `line` (Line of Points), `grid` (Grid). |

## Torus

`sop::torus::v1` · new nodes are named `torus1`, `torus2`, … · Tab finds it by `torus`, `donut`, `ring`

Creates a torus of four-sided polygons around an axis.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Major Radius | `rad1` | float | `1` | From the axis to the middle of the tube. |
| Minor Radius | `rad2` | float | `0.5` | The radius of the tube itself. |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the torus is. A tuple, stored as `tx`, `ty`… . |
| Orientation | `orient` | menu | `y` | The axis the shape is built around. One of `x` (X Axis), `y` (Y Axis), `z` (Z Axis). |
| Rows | `rows` | int | `12` | Points around the tube, at least 3. |
| Columns | `cols` | int | `24` | Points around the axis, at least 3. |

## Tube

`sop::tube::v1` · new nodes are named `tube1`, `tube2`, … · Tab finds it by `tube`, `cylinder`, `cone`

Creates a tube of four-sided polygons around an axis, open or with end caps; different radii make a cone.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Top Radius | `rad1` | float | `1` | The radius at the top end. |
| Bottom Radius | `rad2` | float | `1` | The radius at the bottom end. |
| Height | `height` | float | `1` | The length along the axis. |
| Center | `t` | float×3 | `0`, `0`, `0` | Where the middle of the tube is. A tuple, stored as `tx`, `ty`… . |
| Orientation | `orient` | menu | `y` | The axis the shape is built around. One of `x` (X Axis), `y` (Y Axis), `z` (Z Axis). |
| Rows | `rows` | int | `2` | Rings of points from bottom to top, at least 2. |
| Columns | `cols` | int | `12` | Points around each ring, at least 3. |
| End Caps | `cap` | toggle | `false` | Close each end with one polygon. |

## UV Project

`sop::uvproject::v1` · new nodes are named `uvproject1`, `uvproject2`, … · Tab finds it by `up`, `uvproject`, `uv`, `uvtexture`, `projection`, `texture`

Gives vertices a uv by projecting their points through a frame: planar, cylindrical, spherical or box. Writes vertex uv; a point uv is removed.

**Inputs:**

- 0: Geometry, geometry, required — The geometry to give uv.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Primitives to project: a pattern, empty for all. The others keep the uv they had. |
| Projection | `projection` | menu | `planar` | Planar looks down the frame's Z; Cylindrical and Spherical wrap around its Y; Box projects each polygon along the frame axis its normal is closest to. One of `planar` (Planar), `cylindrical` (Cylindrical), `spherical` (Spherical), `box` (Box). |
| Translate | `t` | float×3 | `0`, `0`, `0` | The frame's centre: a point here lands on uv (0.5, 0.5). A tuple, stored as `tx`, `ty`… . |
| Rotate Order | `rOrd` | menu | `xyz` | The order in which the frame's rotations about X, Y and Z apply. One of `xyz` (X Y Z), `xzy` (X Z Y), `yxz` (Y X Z), `yzx` (Y Z X), `zxy` (Z X Y), `zyx` (Z Y X). |
| Rotate | `r` | float×3 | `0`, `0`, `0` | Degrees the frame turns about each axis. A tuple, stored as `rx`, `ry`… . |
| Scale | `s` | float×3 | `1`, `1`, `1` | The size of the projection along the frame's X, Y and Z: one tile of uv spans this far. Zero counts as 1. A tuple, stored as `sx`, `sy`… . |
| Fix Seams | `fixseams` | toggle | `true` | Cylindrical and Spherical: a polygon crossing the seam gets whole uv instead of stretching across the map. |

## UV Transform

`sop::uvtransform::v1` · new nodes are named `uvtransform1`, `uvtransform2`, … · Tab finds it by `ut`, `uvtransform`, `uv`, `uvxform`

Moves, rotates and scales uv about a pivot, as Transform does positions. Works on the vertex uv, else the point uv.

**Inputs:**

- 0: Geometry, geometry, required — Geometry with a uv attribute (vertex or point).

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Which points or primitives' uv moves (the vertices on them). Empty: all. |
| Group Type | `grouptype` | menu | `guess` | Whether Group names points or primitives. Guess: points when it names a point group and no primitive group, else primitives. One of `guess` (Guess from Group), `points` (Points), `prims` (Primitives). |
| Transform Order | `xOrd` | menu | `srt` | The order in which scale, rotate and translate apply. One of `srt` (Scale Rot Trans), `str` (Scale Trans Rot), `rst` (Rot Scale Trans), `rts` (Rot Trans Scale), `tsr` (Trans Scale Rot), `trs` (Trans Rot Scale). |
| Rotate Order | `rOrd` | menu | `xyz` | The order in which the rotations about X, Y and Z apply; turning uv in its plane is Rotate Z. One of `xyz` (X Y Z), `xzy` (X Z Y), `yxz` (Y X Z), `yzx` (Y Z X), `zxy` (Z X Y), `zyx` (Z Y X). |
| Translate | `t` | float×3 | `0`, `0`, `0` | How far to move in uv. A tuple, stored as `tx`, `ty`… . |
| Rotate | `r` | float×3 | `0`, `0`, `0` | Degrees about each axis; Z turns uv in its plane. A tuple, stored as `rx`, `ry`… . |
| Scale | `s` | float×3 | `1`, `1`, `1` | Scale along each axis; negative mirrors. A tuple, stored as `sx`, `sy`… . |
| Pivot | `p` | float×3 | `0`, `0`, `0` | The uv rotation and scale happen about; (0.5, 0.5) is the middle of the 0..1 square. A tuple, stored as `px`, `py`… . |
| Uniform Scale | `scale` | float | `1` | Multiplies the scale on every axis. |

## Transform

`sop::xform::v1` · new nodes are named `xform1`, `xform2`, … · Tab finds it by `xform`, `transform`, `move`, `rotate`, `scale`

Moves, rotates and scales the input geometry about a pivot. Normals (N) turn with it.

**Inputs:**

- 0: Geometry, geometry, required

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Group | `group` | string | (empty) | Which points, primitives or edges to move (the points of the primitives or edges). Empty: everything. Names, globs, numbers and ranges, edges as `p0-1`, `^` to exclude. |
| Group Type | `grouptype` | menu | `guess` | Whether Group names points, primitives or edges (the points at their ends). Guess: edges when it names an edge group or edges such as `p0-1` and nothing else, points when it names a point group and no primitive group, else primitives. One of `guess` (Guess from Group), `points` (Points), `prims` (Primitives), `edges` (Edges). |
| Transform Order | `xOrd` | menu | `srt` | The order in which scale, rotate and translate apply. One of `srt` (Scale Rot Trans), `str` (Scale Trans Rot), `rst` (Rot Scale Trans), `rts` (Rot Trans Scale), `tsr` (Trans Scale Rot), `trs` (Trans Rot Scale). |
| Rotate Order | `rOrd` | menu | `xyz` | The order in which the rotations about X, Y and Z apply. One of `xyz` (X Y Z), `xzy` (X Z Y), `yxz` (Y X Z), `yzx` (Y Z X), `zxy` (Z X Y), `zyx` (Z Y X). |
| Translate | `t` | float×3 | `0`, `0`, `0` | How far to move. A tuple, stored as `tx`, `ty`… . |
| Rotate | `r` | float×3 | `0`, `0`, `0` | Degrees about each axis. A tuple, stored as `rx`, `ry`… . |
| Scale | `s` | float×3 | `1`, `1`, `1` | Scale along each axis; negative mirrors. A tuple, stored as `sx`, `sy`… . |
| Pivot | `p` | float×3 | `0`, `0`, `0` | The point rotation and scale happen about. A tuple, stored as `px`, `py`… . |
| Uniform Scale | `scale` | float | `1` | Multiplies the scale on every axis. |

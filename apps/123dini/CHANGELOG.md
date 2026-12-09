# Changelog

What changes for someone who uses 123dini, newest first. Add a line under Unreleased in the change that makes it: what they can do now, or what works differently.

## Unreleased

- Runs on lovely-nodes 0.6.0: in the network view, C colours the selected nodes and Shift+Z gives them a shape; ports name themselves in their tooltips; the Tab menu and Parameter panel gain what lovely-nodes 0.6.0 added (see its changelog).
- New node: UV Project. Gives vertices a uv by a planar, cylindrical, spherical or box projection through a frame you place with Translate, Rotate and Scale; Fix Seams keeps polygons across the seam whole.
- New node: UV Transform. Moves, rotates and scales uv about a pivot, as Transform does positions, for a group of points or primitives.
- UV checker in the viewport toolbar: faces are tiled with a checker by their uv, so stretching and seams show; the line at the top says "no uv" when the geometry has none.
- UV view: U over the viewport (or the toolbar) shows the geometry laid out in uv over the 0..1 square, with its own camera (pan and zoom). Picking points, edges and primitives there selects them on the geometry, and point numbers are the geometry's.

## 1.0 — 2026-12-08

The first release: procedural polygon modeling in the browser, published at https://123dini.mishazawa.workers.dev.

- The page loads less code: the main script is 400 kB instead of 626 kB (125 kB instead of 197 kB compressed); the operations and the snippet compiler load only in the cook worker.
- The viewport's buffers for a million points take about 0.24 s instead of 0.33 s, so a big mesh shows sooner after a cook.
- For-Each loops hold far less memory: a body node keeps two iterations' results, not one per iteration. An unchanged loop still costs nothing; an edit inside the body recooks every iteration.
- File Cache contents stored by another version of the app are dropped on load with a notice naming them, instead of being loaded in a shape the app may not read.
- New layout: the network view takes the full height on the right, the viewport and the spreadsheet share the left (three quarters and a quarter). Splitters between the panes move, and the layout is remembered.
- The Parameter panel floats over the network view's top right corner; P (or Parameters in the status line) shows and hides it, and its left edge widens it.
- The problems panel is now a status line under the network view: the count, the first error and the lines printed; a click opens the whole list.
- Spreadsheet rows can be picked: click, Shift+click a range, Ctrl/Cmd+click one more. Points and primitives of the display geometry are picked in the viewport too.
- The viewport toolbar's tooltips show at once on hover.
- Node help in the app: Help in the menu bar, or F1, shows the selected node's page (what it does, its inputs, every parm with its default and what it does, its buttons), or the list of all nodes when none is selected.
- Examples ▾ in the menu bar opens a ready scene: House, Pebbles (Scatter and Copy to Points), City Blocks (a For-Each loop), Twisted Ring (Sweep) and Rounded Box (PolyBevel and Subdivide). Opening a scene or an example frames its geometry in the viewport.
- On a first visit the network view shows the starting nodes, framed, instead of an empty area.
- lovely-nodes 0.5.2: selected nodes are edged light grey (the current one stays orange); R sets display only when one node is selected; a click on the template strip or W moves template to that node, as display moves (Shift adds); double-click a node's name to rename it.
- The app is published at https://123dini.mishazawa.workers.dev, updated with each release.
- File node: Open File… reads a Wavefront `.obj` (polygons, polylines, `uv`, normals, point colours, and `g`/`o` names as primitive groups). The geometry is kept in this browser across reloads; a scene opened elsewhere asks for the file again.
- The ground grid's axes are coloured as the gizmo's: X red, Z blue, and a green Y axis in orthographic views.
- Export: Export OBJ and Export glTF in the menu bar download the display node's geometry as a Wavefront `.obj` or a binary glTF `.glb`, named after the scene. OBJ keeps polygons, polylines, `uv` and `N`; glTF keeps polygons (triangulated), polylines, `N`, `Cd` and `uv`.
- The Template and Lock flags of lovely-nodes 0.5 work. A templated node shows its geometry in the viewport as a grey wire behind the display node, not pickable. A locked node keeps the geometry it had when locked: changes above it no longer reach it, its inputs are not cooked, and the lock survives a reload (not a scene file: opening one freezes locked nodes again from what they cook to).
- For-Each loops, as in Houdini: Block Begin and Block End around a body, run once per primitive, point or named piece, a number of times, or feeding each result into the next; the results merged or the last one kept. Block Metadata gives the iteration (`detail(1, "iteration")` in a wrangle), and parm expressions read it with `detail("../foreach_count1", "iteration", 0)`. Tab offers ready-made loops (For-Each Primitive, For-Each Named Primitive, For-Each Point, For Loop, For Loop with Feedback), each with a Block Metadata beside it that may stay unwired.
- Cooking runs in the background: the page stays responsive while a big network cooks (a million points no longer freezes it), and a wrangle may loop up to 100 million times instead of 10 million.
- Faster on big meshes: Normal, the viewport's buffers and its edges take about a quarter of the time they did (a million points: Normal 1.4 s → 0.2 s, buffers 1.3 s → 0.3 s).
- Add takes its points one by one (Number of Points, then Use Point and Position for each), and Attribute Create makes several attributes in one node (Number of Attributes), as in Houdini. Breaking: an Add or Attribute Create saved before loses its points or attribute settings; set them again.
- Group parms have a ▾ menu listing the groups of the node's input (of the class Group Type names); a pick adds the group to the pattern, or takes it out.
- Vector parms (Size, Center, Translate, …) are one row of three fields in the Parameter panel. Scenes load as before.
- lovely-nodes 0.3: type an expression straight into a number field (`(ch ../box1/sizey) * 2`), and right-click a parm to copy it or paste a reference.
- Orthographic camera: O (or the toolbar's projection button) switches between perspective and orthographic. Axis views (the gizmo, Space+2/3/4) are orthographic and stay so when you tumble; Space+1 or O brings perspective back.
- Axis views: a gizmo in the viewport's top right corner turns the view to look along X, Y or Z with a click (and tumbles when dragged); Space+2 top, Space+3 front, Space+4 right, Space+1 back to the view before.
- H over the viewport goes back to the home view; F frames the selected points, edges or primitives, and everything when nothing is selected. Both are toolbar buttons too.
- Wireframe in the viewport: W (or the toolbar's shading button) cycles wireframe, shaded, and shaded with edges. Wireframe shows every edge through the mesh, and every number.
- Point and primitive numbers hide behind the mesh, as in Houdini; a primitive's number sits at its centre in 3D.
- The viewport toolbar's Points button draws every point as a dot, not only the ones no primitive uses.
- The viewport has a toolbar of icons along its right edge in place of the `#pt` / `#prim` buttons; what it shows (point and primitive numbers so far) is remembered across reloads.
- New node: Scatter. It spreads Total Count points over the input's polygons (or a group of them), evenly by area; the same Global Seed gives the same points.
- New nodes: Bound (a box round the input or a group, with padding), Measure (each primitive's perimeter, or a polyline's length, or its area, as a primitive attribute) and Sort (renumbers points and primitives by vertex order, at random, along an axis or vector, by an attribute, or reversed).
- New node: Attribute Transfer. It copies point attributes from its second input onto the nearest points of the first, within a distance, blending neighbours within Blend Width.
- New node: Attribute Promote. It moves an attribute to another class (points to primitives, primitives to points, anything to the detail, …), combining values by Average, Minimum, Maximum, Sum, First or Last.
- New node: Attribute Create. It adds an attribute (Float, Integer, Vector 2/3/4 or String) on points, vertices, primitives or the detail, set to Value on a group's elements and Default on the others; on an existing attribute of that type, only the group's elements change.
- New nodes: Null (passes its input on, a named place in the network) and Switch (passes on the input Select Input picks; the other inputs are not computed at all).
- New node: Add. It adds points typed as positions (`0,0,0 1,0,0`), with or without an input; Delete Geometry But Keep Points leaves only the input's points, Remove Unused Points drops the ones no primitive uses.
- Picking a group as in Houdini: select a node, press Enter over the viewport, pick (2, 3, 4 switch points, edges, primitives as the node allows), Enter writes the picks into its Group, Esc cancels. The viewport shows the node's input meanwhile. G and Delete make a Group or Blast and go straight into picking for it; Esc removes it again.
- Transform moves edges: Group Type Edges (or a pattern such as `p0-1`) moves the points of those edges.
- New node: PolyBevel. It bevels edges, every sharp one by default or an edge pattern or group, into a strip of Divisions quads with a round or flat profile; where beveled edges meet, a corner polygon closes the shape.
- Edge groups. The Group node makes them (type Edges, by pattern such as `p0-1 p3-7`, bounding box or the angle between faces), the viewport picks edges with 3 and G groups them, and every node keeps them on the right points.
- New node: Sweep. It carries a ribbon, a square or round tube, or the shapes of its second input along curves, with Scale, Twist, Roll and End Caps; the section does not twist on its own, and follows up (or N) on the curve where given.
- New node: Subdivide. Catmull-Clark smoothing of polygons, Depth levels deep; point attributes are smoothed with the shape, vertex attributes such as uv interpolated across faces, and the border of an open surface keeps its corners or rounds them.
- New node: Clip. It cuts polygons and polylines by a plane and keeps the part above it, below it, or both; attributes are interpolated where they are cut.
- New node: Mirror. It adds a mirrored copy of the geometry, or of a primitive group, across a plane; the copy faces out like the original, N is mirrored with it, and points meeting on the plane are fused.
- New node: PolyExtrude. It pushes faces out along their normals, as connected pieces or one by one, with Inset, Twist and Divisions; open polylines become ribbons. The front, side walls and back go into the groups extrudeFront, extrudeSide and extrudeBack.
- New node: Divide. It splits polygons into convex pieces of at most Maximum Edges sides; with 3, the default, it triangulates, concave polygons included.

- New nodes: Reverse (polygons face the other way, polylines run from their other end; their `N` is negated to match) and Fuse (points closer than Snap Distance become one, at their average; repeated vertices and the primitives left degenerate are removed).

- New node: Normal. It adds `N` to vertices (edges sharper than the Cusp Angle stay hard, 180 smooths everything), points, primitives or the detail, weighting faces equally, by corner angle or by area. The viewport shades with it, so a low-poly sphere looks round.

- New nodes: Sphere (a UV sphere of quads, or a subdivided icosahedron with Primitive Type Polygon), Tube (with end caps; two radii make a cone), Circle (a whole circle, an open arc or a sliced wedge) and Torus.

- New nodes: Line (points along a direction) and Curve (points typed as `x,y,z` separated by spaces, with Close). Both make polylines, open lines that are drawn as lines and never filled; a wrangle makes one with `addprim(0, "polyline", …)`. The spreadsheet's primitives table shows whether each is closed.
- Concave polygons fill correctly in the viewport, and picking hits them only inside their outline.
- The viewport colours geometry by `Cd` (vertex, point, primitive or detail) and shades it by `N` (vertex or point) when they exist.

- Pick in the viewport: S enters select mode (2 for points, 4 for primitives, Esc to go back), click to pick, drag a box, Shift adds, Ctrl/Cmd toggles, Alt + drag still orbits. Picked elements show in orange. Delete makes a Blast of them, G a Group, after the display node.
- New nodes: Blast (delete points or primitives, or everything else) and Group (a point or primitive group by pattern, bounding box, facing direction or expression, combined with an existing group).
- Transform, Attribute Wrangle and Copy to Points have a Group parm: group names, numbers and ranges (`0-3 7`), `^` to exclude; empty means everything.
- The spreadsheet shows the selected node (the display node when nothing is selected), and every row: it scrolls through any number of elements.
- Point and primitive numbers in the viewport, with the #pt and #prim buttons in its corner.
- New, Open and Save in a menu bar above the viewport (Ctrl/Cmd+S saves, Ctrl/Cmd+O opens). A scene is a `.json` file with the network and its layout. New and Open ask before throwing away changes not saved to a file.
- A reload loses nothing: the scene is autosaved in the browser and comes back when the page opens, and File Cache contents are kept in the browser too.
- Dragging a parm slider cooks at most once per screen frame, with the latest value, so a drag over a heavy network no longer queues up cooks the screen never shows.
- A File Cache node (Tab menu). Save to Cache stores the geometry arriving at its input under its Cache Name. With Load from Cache on, it outputs the stored geometry and nothing above it is cooked, so edits upstream no longer recook the nodes below. Off, it passes its input through.
- The Attribute Wrangle's inputs are labelled Input 1 … Input 4. What each one is for shows as a tooltip on its label.
- A 3D viewport shows the display node's geometry, shaded with its edges on top, over a ground grid; points without polygons show as dots. Left drag orbits, middle drag (or Shift + left) pans, right drag (or Ctrl/Cmd + left) and the wheel zoom, F frames the geometry.
- New nodes: Box, Grid (XY, YZ or ZX plane, rows and columns), Transform (translate, rotate, scale, pivot, transform and rotate order; normals turn with it), Merge (any number of wires into one input, merged in wire order, which the Parameter panel can reorder; attributes and groups are combined) and Copy to Points (a copy on every target point, placed by `P`, `pscale`, `scale`, `orient` or `N` and `up`).
- Snippets and parm expressions have the everyday scalar math: `fit01`, `fit10`, `fit11`, `efit`, `clamp`, `min`/`max` (2 to 8 arguments), `abs`, `sign`, `lerp`, `smooth`, `select`, `floor`, `ceil`, `round`, `rint`, `trunc`, `frac`, `pow`, `sqrt`, `cbrt`, `exp`, `log`, `log10`, `sin` … `tanh`, `atan2`, `radians`, `degrees`, `isnan`, `isfinite`. Most also take vectors, component by component (`floor(@P)`); `abs`, `sign`, `min`, `max` and `clamp` of ints stay ints.
- Snippets and parm expressions have vector math: `length`, `length2`, `distance`, `distance2`, `normalize` (a zero vector stays zero), `dot`, `cross`, `getcomp` (vectors and matrices), `min`/`max`/`avg`/`sum` of a vector's components, `reflect` and `refract`. Snippets also have `setcomp(v, value, index)` and `setcomp(m, value, row, col)`, which change the vector or matrix you pass.
- A node whose cook has a problem is marked in the network view, red for an error and yellow for a warning; a snippet problem also marks the wrangle's Snippet parm. The problems panel still lists them with the `printf` output.
- The wrangle's Snippet is a multi-line field: Enter starts a new line, Tab indents, and the edit is committed on leaving the field or with Ctrl/Cmd+Enter.
- Snippets read any element of any input: `prim()`, `vertex()` (by vertex number or by primitive and corner), `detail()`, `attrib()` (class by name, groups as `"pointgroup"`, …), `npoints()`, `nprimitives()`, `nvertices()`, and whether an attribute exists, its type and its size (`haspointattrib()`, `hasattrib()`, `pointattribtype()`, `attribtype()`, `pointattribsize()`, `attribsize()` and the prim, vertex and detail forms).
- Every function that reads geometry takes the input as a string too, as in Houdini: `point("opinput:1", "P", 0)`. `"op:/path"` stops the snippet with a problem: wire that node into an input instead.
- Snippets can walk the mesh: `primpoints`, `primvertices`, `primvertexcount`, `pointprims`, `pointvertices`, `vertexpoint`, `vertexprim`, `vertexprimindex`, `vertexindex`, `primpoint`, `neighbours`, `neighbourcount` and `neighbour` (lists come back in ascending order).
- Snippets can work with half-edges: `pointhedge`, `primhedge`, `vertexhedge` and the `hedge_*` functions (`hedge_next`, `hedge_prev`, `hedge_nextequiv`, `hedge_srcpoint`, `hedge_dstpoint`, `hedge_primary`, …); a half-edge is a vertex number, as in Houdini.
- Snippets and parm expressions have string functions: `sprintf`, `strlen`, `concat`, `split`, `join`, `strip`/`lstrip`/`rstrip`, `toupper`/`tolower`, `startswith`/`endswith`, `find`, `replace`, `match` (glob), `re_match`, `re_find`, `re_replace`, `re_split`, `itoa`, `atoi` (with a base), `atof`, `isdigit`, `isalpha`, `chr`, `ord`. In snippets, `re_find(start_pos, end_pos, regex, input)` also fills two int arrays with where the match and its groups start and end. Lengths and offsets count UTF-8 bytes; a bad regular expression matches nothing.
- Snippets can find nearby points of any input: `nearpoint(1, @P)` (the nearest point, or -1; optional max distance), `nearpoints(1, @P, 0.5, 8)` and `pcfind(1, "P", @P, 0.5, 8)` (point numbers, nearest first; `pcfind(…, dists)` also fills a float array with their distances), each optionally limited to a point group pattern, as `expandpointgroup` takes it (`nearpoint(1, "tips", @P)`, `"* ^0-9"`). Fast on large inputs: a search grid is built once per run.
- Snippets and parm expressions have `rand()` and `random()` (0 to 1, float or vector results) and the rest of the noise family: `xnoise()` (simplex, 0 to 1), `onoise()` (Perlin, about -1 to 1), `snoise()` (sparse convolution, about -1.7 to 1.7; both with periods and turbulence), `pnoise()` (periodic) and the divergence-free `curlnoise()` and `curlxnoise()`. They are our own implementations with Houdini's ranges and character, not its exact numbers.
- Snippets have the array functions: `append`, `push`, `pop`, `insert`, `removeindex`, `removevalue` and `resize` change the array you pass (it must be a variable, element or member), and `reverse`, `sort`, `argsort`, `reorder`, `find`, `isvalidindex`, `sum`, `avg`, `min`, `max` and `slice` give new values; the second group also works in parm expressions.
- Snippets have the dict functions `keys(d)`, `isvalidindex(d, key)` and `removeindex(d, key)`.
- Snippets can set attributes of any element: `setpointattrib`, `setprimattrib`, `setvertexattrib`, `setdetailattrib` and `setattrib`, with the modes `"set"`, `"add"`, `"min"`, `"max"` and `"mult"`. A missing attribute is created, and points added in the same run can be written.
- Snippets can build and delete geometry: `addprim(0, "poly", …)`, `addvertex`, `addpoint(0, ptnum)` (a copy of a point), `removepoint`, `removeprim` and `removevertex`. Elements are renumbered after the run.
- Snippets can read and set group membership of any element: `inpointgroup`, `setpointgroup`, `expandpointgroup`, `npointsgroup` and their prim and vertex forms. Patterns such as `"left right"`, `"* ^left"` and `"0-10:2"` are supported.
- Snippets and parm expressions have matrix and rotation functions: `ident`, `transpose`, `invert`, `determinant`, `maketransform` (rotations in degrees, with `XFORM_SRT` … and `XFORM_XYZ` … defined), `cracktransform` (one part as a vector), `lookat`, `dihedral`, `quaternion`, `qrotate`, `qmultiply`, `qinvert`, `qconvert`, `slerp`, `eulertoquaternion`, `quaterniontoeuler`. Snippets also have `translate`, `rotate`, `scale`, `pretranslate`, `prerotate` and `prescale`, which change the matrix you pass (`rotate(m, radians(45), {0, 1, 0});`, rotations in radians, `XAXIS`/`YAXIS`/`ZAXIS` defined), and `cracktransform(trs, xyz, pivot, m, t, r, s)`, which fills all the parts at once. Not yet: `slerp` over arrays.
- Snippets have the first library functions: `fit()` (floats and vectors), `noise()` (Perlin-style, 0 to 1, as a float or a vector; not Houdini's exact numbers), `point(input, "name", ptnum)` to read any point's attribute from any input, and `addpoint(0, pos)` to add points (with `geoself()`). `fit()` and `noise()` also work in parm expressions. A function with float and vector versions takes the one its result is used as, also through arithmetic: `@P.y += noise(@P) * 2;` is float noise, `@Cd = noise(@P);` vector noise.
- Parm values can be expressions in the snippet language (`{ "expr": "(ch ../box1/size) * 2" }` in a saved graph): `(ch path)` reads another node's parm, the expression is evaluated when the node cooks, and the node recooks when the parm it reads changes. A broken reference, a cycle or an expression that does not compile is shown as a problem on the node.
- A snippet can no longer freeze or crash the page: nesting deeper than 256 levels is a compile problem, and a run that grows an array or dict past 10 million entries or a string past 64M characters stops with a problem; `printf` output is cut after 10,000 calls or lines.
- Fixed: `f(a[i++])` with a by-reference parameter stepped `i` twice and wrote to the wrong element; a function named like another function's helper (`bump_out`) or a struct method (`S__get`) no longer breaks the snippet.
- Snippets run over points, vertices, primitives or detail (the Run Over menu); `@ptnum`, `@vtxnum`, `@primnum`, `@numpt` and friends give the current element's numbers.
- Snippets can use `#define` (with arguments too), `#ifdef`/`#if`, and math constants such as `M_PI` and `M_E` without an include.
- `ch("name")` and its typed forms (`chf`, `chi`, `chv`, `chu`, `chp`, `chs`) read the wrangle's own parms.
- `@opinput1_name` (up to `@opinput3_`) reads attribute `name` from the wrangle's other inputs, at the same element number.
- `@group_name` reads and sets whether the current element is in group `name`.
- An endless loop in a snippet stops with a problem instead of freezing the page; the wrangle's snippet parm is now labelled "Snippet".
- Snippets can define functions (overloads, by-reference parameters, nested functions) and structs (member defaults, constructors, methods with `this` and `obj->method()`).
- Snippets have arrays (`float a[] = {1, 2};`, `array(…)`, `a[i]`, `a[-1]`, slices `a[1:4:2]`, growth on write, `len`, `set()` between arrays and vectors or matrices), `foreach` over arrays and strings, byte indexing and slicing of strings (`s[0]`, `s[2:]`), and dicts (`dict d; d["k"] = 1; int i = d["k"];`).
- The app opens with a Test Geometry node wired into an Attribute Wrangle: edit the snippet (`@P.y += 0.1;`) or the Run Over menu and see the result in a spreadsheet of points, vertices, primitives or detail, with snippet errors (line:column) and `printf` output in a problems panel.
